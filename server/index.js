const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const cors = require("cors");
const dotenv = require("dotenv");
const express = require("express");
const TelegramBot = require("node-telegram-bot-api");
const admin = require("firebase-admin");

dotenv.config();

const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = String(process.env.ADMIN_ID || "");
const WEBAPP_URL = process.env.WEBAPP_URL || "";
const PORT = Number(process.env.PORT || 8080);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "";
const INITDATA_MAX_AGE = Number(process.env.INITDATA_MAX_AGE || 86400);

let serviceAccount;
const serviceAccountFile = process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
if (serviceAccountFile) {
  const resolvedPath = path.isAbsolute(serviceAccountFile)
    ? serviceAccountFile
    : path.join(__dirname, serviceAccountFile);
  try {
    const raw = fs.readFileSync(resolvedPath, "utf8");
    serviceAccount = JSON.parse(raw);
  } catch (err) {
    console.error("Failed to read FIREBASE_SERVICE_ACCOUNT_FILE.");
    process.exit(1);
  }
} else if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  try {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } catch (err) {
    console.error("Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON.");
    process.exit(1);
  }
} else {
  console.error(
    "Missing FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_FILE."
  );
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(
  cors({
    origin: CLIENT_ORIGIN
      ? CLIENT_ORIGIN.split(",").map((o) => o.trim())
      : true
  })
);

function getInitData(req) {
  return (
    req.header("x-telegram-initdata") ||
    req.header("x-telegram-init-data") ||
    req.header("x-init-data") ||
    req.query.initData ||
    ""
  );
}

function timingSafeEquals(a, b) {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function verifyInitData(initData) {
  if (!initData || !BOT_TOKEN) {
    return { ok: false, error: "missing_initdata_or_token" };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) {
    return { ok: false, error: "missing_hash" };
  }

  params.delete("hash");
  const entries = Array.from(params.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(BOT_TOKEN)
    .digest();

  const calculatedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  if (!timingSafeEquals(calculatedHash, hash)) {
    return { ok: false, error: "hash_mismatch" };
  }

  const authDateRaw = params.get("auth_date");
  if (authDateRaw) {
    const authDate = Number(authDateRaw);
    const now = Math.floor(Date.now() / 1000);
    if (Number.isFinite(authDate) && now - authDate > INITDATA_MAX_AGE) {
      return { ok: false, error: "initdata_expired" };
    }
  }

  let user = null;
  const userRaw = params.get("user");
  if (userRaw) {
    try {
      user = JSON.parse(userRaw);
    } catch (err) {
      return { ok: false, error: "invalid_user_json" };
    }
  }

  return { ok: true, user };
}

function requireAdmin(req, res, next) {
  const initData = getInitData(req);
  const verification = verifyInitData(initData);
  if (!verification.ok) {
    return res.status(401).json({ error: "unauthorized" });
  }

  const userId = verification.user?.id;
  if (!userId || String(userId) !== ADMIN_ID) {
    return res.status(403).json({ error: "forbidden" });
  }

  req.telegramUser = verification.user;
  next();
}

function mapProduct(doc) {
  const data = doc.data();
  const createdAt = data.createdAt?.toDate
    ? data.createdAt.toDate().toISOString()
    : null;
  const updatedAt = data.updatedAt?.toDate
    ? data.updatedAt.toDate().toISOString()
    : null;
  return {
    id: doc.id,
    ...data,
    createdAt,
    updatedAt
  };
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.get("/api/products", async (req, res) => {
  try {
    const snapshot = await db
      .collection("products")
      .orderBy("createdAt", "desc")
      .get();
    const items = snapshot.docs.map(mapProduct);
    res.json(items);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "failed_to_fetch_products" });
  }
});

app.get("/api/admin/status", (req, res) => {
  const initData = getInitData(req);
  const verification = verifyInitData(initData);
  const isAdmin =
    verification.ok &&
    verification.user?.id &&
    String(verification.user.id) === ADMIN_ID;
  res.json({ isAdmin });
});

app.post("/api/products", requireAdmin, async (req, res) => {
  const { name, description, price, imageUrl } = req.body;
  if (!name || price === undefined || price === "") {
    return res.status(400).json({ error: "missing_fields" });
  }
  if (!imageUrl) {
    return res.status(400).json({ error: "missing_image_url" });
  }

  try {
    const docRef = await db.collection("products").add({
      name,
      description: description || "",
      price,
      imageUrl,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.json({ id: docRef.id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "failed_to_create_product" });
  }
});

app.put("/api/products/:id", requireAdmin, async (req, res) => {
  const productId = req.params.id;
  const docRef = db.collection("products").doc(productId);
  const snapshot = await docRef.get();
  if (!snapshot.exists) {
    return res.status(404).json({ error: "not_found" });
  }

  const { name, description, price, imageUrl } = req.body;
  const updates = {
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };
  if (name !== undefined) updates.name = name;
  if (description !== undefined) updates.description = description;
  if (price !== undefined) updates.price = price;
  if (imageUrl !== undefined) updates.imageUrl = imageUrl;

  try {
    await docRef.update(updates);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "failed_to_update_product" });
  }
});

app.delete("/api/products/:id", requireAdmin, async (req, res) => {
  const productId = req.params.id;
  const docRef = db.collection("products").doc(productId);
  const snapshot = await docRef.get();
  if (!snapshot.exists) {
    return res.status(404).json({ error: "not_found" });
  }

  try {
    await docRef.delete();
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "failed_to_delete_product" });
  }
});

const clientDist = path.join(__dirname, "..", "webapp", "dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

if (BOT_TOKEN) {
  const bot = new TelegramBot(BOT_TOKEN, { polling: true });
  bot.onText(/\/start/, (msg) => {
    if (!WEBAPP_URL) {
      bot.sendMessage(
        msg.chat.id,
        "WebApp URL is not configured. Set WEBAPP_URL in .env."
      );
      return;
    }

    bot.sendMessage(msg.chat.id, "Open the shop:", {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Open Mini App",
              web_app: { url: WEBAPP_URL }
            }
          ]
        ]
      }
    });
  });
} else {
  console.warn("BOT_TOKEN is missing. Telegram bot is not started.");
}
