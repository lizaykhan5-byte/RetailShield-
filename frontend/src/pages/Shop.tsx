import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, money } from "../api";
import { Empty, Icon, Loading, Messages, PageHeader, SearchBox } from "../components/ui";

type Branch = { id: number; name: string; city: string; address: string; phone: string };
type Category = { id: number; name: string };
type Product = { id: number; name: string; description: string; category_name: string; image_url: string; price: string; stock: number };

function readBranch() {
  try { return Number(localStorage.getItem("shopBranch")) || 0; } catch { return 0; }
}

export default function Shop() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branch, setBranch] = useState(readBranch());
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState(0);
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<Product[] | null>(null);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [cartCount, setCartCount] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api("shop/branches/"), api("my/addresses/").catch(() => [])]).then(([b, addresses]: [Branch[], { city: string; is_default: boolean }[]]) => {
      setBranches(b);
      if (!b.some((x) => x.id === branch) && b.length) {
        const city = (addresses.find((a) => a.is_default) ?? addresses[0])?.city?.toLowerCase();
        setBranch((b.find((x) => x.city.toLowerCase() === city) ?? b[0]).id);
      }
    }).catch((e) => setError(e.message));
    api("shop/categories/").then(setCategories).catch(() => {});
    api("cart/").then((c) => setCartCount(c.count)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!branch) return;
    try { localStorage.setItem("shopBranch", String(branch)); } catch {  }
    const params = new URLSearchParams({ branch: String(branch) });
    if (category) params.set("category", String(category));
    if (search.trim()) params.set("search", search.trim());
    const timer = setTimeout(() => {
      api(`shop/products/?${params}`).then(setProducts).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [branch, category, search]);

  async function add(p: Product) {
    setError("");
    try {
      const cart = await api("cart/", { method: "POST", body: JSON.stringify({ product: p.id, quantity: qty[p.id] ?? 1 }) });
      setCartCount(cart.count);
      setMessage(`${p.name} added to your cart.`);
    } catch (err) { setError((err as Error).message); }
  }

  const current = branches.find((b) => b.id === branch);

  return (
    <div className="stack">
      <PageHeader title="Shop" subtitle={current ? `Delivered from ${current.name}, ${current.address || current.city}` : "Choose a branch"}
        actions={<Link to="/cart"><button><Icon name="cart" size={16} /> Cart ({cartCount})</button></Link>} />
      <Messages message={message} error={error} clear={() => { setMessage(""); setError(""); }} />
      <div className="card">
        <div className="toolbar">
          <select value={branch} onChange={(e) => setBranch(Number(e.target.value))} aria-label="Branch">
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={category} onChange={(e) => setCategory(Number(e.target.value))} aria-label="Category">
            <option value={0}>All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <SearchBox value={search} onChange={setSearch} placeholder="Search products" />
        </div>
        {!products ? <Loading /> : products.length === 0 ? <Empty icon="box" title="No products found" text="Try another category or branch." /> : (
          <div className="shop-grid">
            {products.map((p) => (
              <div key={p.id} className="product-card">
                <div className="pic">{p.image_url ? <img src={p.image_url} alt={p.name} /> : <span>{p.name.slice(0, 1)}</span>}</div>
                <div className="info">
                  <small className="muted">{p.category_name || "Other"}</small>
                  <h3>{p.name}</h3>
                  <p>{p.description}</p>
                  <div className="row-between">
                    <span className="price">{money(p.price)}</span>
                    {p.stock > 0
                      ? <span className={`badge ${p.stock < 10 ? "warning" : "success"}`}>{p.stock < 10 ? `Only ${p.stock} left` : "In stock"}</span>
                      : <span className="badge danger">Sold out</span>}
                  </div>
                </div>
                <div className="buy">
                  <input type="number" min={1} max={Math.min(50, p.stock)} value={qty[p.id] ?? 1} aria-label={`Quantity of ${p.name}`}
                    onChange={(e) => setQty({ ...qty, [p.id]: Math.max(1, Number(e.target.value) || 1) })} disabled={p.stock < 1} />
                  <button onClick={() => add(p)} disabled={p.stock < 1}><Icon name="plus" size={14} /> Add to cart</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
