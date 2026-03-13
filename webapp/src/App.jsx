import { useEffect, useMemo, useState } from "react";

const API_BASE = import.meta.env.VITE_API_BASE || "";

function getTelegramInitData() {
  return window.Telegram?.WebApp?.initData || "";
}

function getTelegramUser() {
  return window.Telegram?.WebApp?.initDataUnsafe?.user || null;
}

function buildAuthHeaders(initData) {
  return initData ? { "x-telegram-initdata": initData } : {};
}

export default function App() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    name: "",
    description: "",
    price: "",
    imageUrl: ""
  });
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    price: "",
    imageUrl: ""
  });

  const initData = useMemo(() => getTelegramInitData(), []);
  const user = useMemo(() => getTelegramUser(), []);

  useEffect(() => {
    window.Telegram?.WebApp?.ready?.();
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [items, adminStatus] = await Promise.all([
          fetch(`${API_BASE}/api/products`).then((res) => res.json()),
          fetch(`${API_BASE}/api/admin/status`, {
            headers: buildAuthHeaders(initData)
          }).then((res) => res.json())
        ]);
        setProducts(Array.isArray(items) ? items : []);
        setIsAdmin(Boolean(adminStatus?.isAdmin));
      } catch (err) {
        setError("Failed to load data.");
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [initData]);

  const startEdit = (product) => {
    setEditingId(product.id);
    setEditForm({
      name: product.name || "",
      description: product.description || "",
      price: product.price || "",
      imageUrl: product.imageUrl || ""
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({
      name: "",
      description: "",
      price: "",
      imageUrl: ""
    });
  };

  const refreshProducts = async () => {
    const items = await fetch(`${API_BASE}/api/products`).then((res) =>
      res.json()
    );
    setProducts(Array.isArray(items) ? items : []);
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    setError("");
    if (!createForm.name || !createForm.price || !createForm.imageUrl) {
      setError("Fill name, price, and image URL.");
      return;
    }

    try {
      setBusy(true);
      const res = await fetch(`${API_BASE}/api/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAuthHeaders(initData)
        },
        body: JSON.stringify({
          name: createForm.name.trim(),
          description: createForm.description.trim(),
          price: createForm.price.trim(),
          imageUrl: createForm.imageUrl.trim()
        })
      });

      if (!res.ok) {
        throw new Error("create_failed");
      }

      setCreateForm({
        name: "",
        description: "",
        price: "",
        imageUrl: ""
      });
      await refreshProducts();
    } catch (err) {
      setError("Failed to create product.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (event, productId) => {
    event.preventDefault();
    setError("");
    if (!editForm.name || !editForm.price) {
      setError("Name and price are required.");
      return;
    }

    try {
      setBusy(true);
      const res = await fetch(`${API_BASE}/api/products/${productId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...buildAuthHeaders(initData)
        },
        body: JSON.stringify({
          name: editForm.name.trim(),
          description: editForm.description.trim(),
          price: editForm.price.trim(),
          imageUrl: editForm.imageUrl.trim()
        })
      });

      if (!res.ok) {
        throw new Error("update_failed");
      }

      cancelEdit();
      await refreshProducts();
    } catch (err) {
      setError("Failed to update product.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (productId) => {
    setError("");
    const confirmDelete = window.confirm("Delete this product?");
    if (!confirmDelete) return;

    try {
      setBusy(true);
      const res = await fetch(`${API_BASE}/api/products/${productId}`, {
        method: "DELETE",
        headers: buildAuthHeaders(initData)
      });

      if (!res.ok) {
        throw new Error("delete_failed");
      }

      await refreshProducts();
    } catch (err) {
      setError("Failed to delete product.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <header className="hero">
        <div>
          <div className="eyebrow">Telegram Mini App Store</div>
          <h1 className="title">ArbShop</h1>
          <p className="subtitle">
            Dark glass catalog with admin-only product control.
          </p>
        </div>
        <div className="user-chip">
          <span className="dot" />
          <span>{user?.first_name || "Guest"}</span>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}
      {loading && <div className="banner">Loading products...</div>}

      {!loading && (
        <section className="grid">
          {products.map((product, index) => (
            <article
              className="card"
              key={product.id}
              style={{ "--i": index }}
            >
              <div className="card-media">
                {product.imageUrl ? (
                  <img src={product.imageUrl} alt={product.name} />
                ) : (
                  <div className="image-fallback">No Image</div>
                )}
              </div>
              <div className="card-body">
                <h3>{product.name}</h3>
                <p>{product.description || "No description."}</p>
                <div className="price">{product.price}</div>
                {isAdmin && (
                  <div className="card-actions">
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => startEdit(product)}
                      disabled={busy}
                    >
                      Edit
                    </button>
                    <button
                      className="danger"
                      type="button"
                      onClick={() => handleDelete(product.id)}
                      disabled={busy}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {isAdmin && (
        <section className="admin">
          <div className="admin-header">
            <h2>Admin Control</h2>
            <p>Only you can add, edit, or remove products.</p>
          </div>

          <form className="form glass" onSubmit={handleCreate}>
            <div className="form-row">
              <label>
                Name
                <input
                  type="text"
                  value={createForm.name}
                  onChange={(event) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      name: event.target.value
                    }))
                  }
                  placeholder="Product name"
                />
              </label>
              <label>
                Price
                <input
                  type="text"
                  value={createForm.price}
                  onChange={(event) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      price: event.target.value
                    }))
                  }
                  placeholder="Price"
                />
              </label>
            </div>
            <label>
              Description
              <textarea
                rows="3"
                value={createForm.description}
                onChange={(event) =>
                  setCreateForm((prev) => ({
                    ...prev,
                    description: event.target.value
                  }))
                }
                placeholder="Short description"
              />
            </label>
            <label>
              Image URL
              <input
                type="text"
                value={createForm.imageUrl}
                onChange={(event) =>
                  setCreateForm((prev) => ({
                    ...prev,
                    imageUrl: event.target.value
                  }))
                }
              />
            </label>
            <button type="submit" disabled={busy}>
              Add Product
            </button>
          </form>

          {editingId && (
            <form
              className="form glass"
              onSubmit={(event) => handleUpdate(event, editingId)}
            >
              <div className="form-row">
                <label>
                  Name
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(event) =>
                      setEditForm((prev) => ({
                        ...prev,
                        name: event.target.value
                      }))
                    }
                  />
                </label>
                <label>
                  Price
                  <input
                    type="text"
                    value={editForm.price}
                    onChange={(event) =>
                      setEditForm((prev) => ({
                        ...prev,
                        price: event.target.value
                      }))
                    }
                  />
                </label>
              </div>
              <label>
                Description
                <textarea
                  rows="3"
                  value={editForm.description}
                  onChange={(event) =>
                    setEditForm((prev) => ({
                      ...prev,
                      description: event.target.value
                    }))
                  }
                />
              </label>
              <label>
                Image URL
                <input
                  type="text"
                  value={editForm.imageUrl}
                  onChange={(event) =>
                    setEditForm((prev) => ({
                      ...prev,
                      imageUrl: event.target.value
                    }))
                  }
                />
              </label>
              <div className="actions">
                <button type="submit" disabled={busy}>
                  Save Changes
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={cancelEdit}
                  disabled={busy}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
