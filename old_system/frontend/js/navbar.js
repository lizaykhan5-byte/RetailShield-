document.getElementById("navbar").innerHTML = `
  <header class="navbar">
    <a href="index.html" class="logo">Elite<span>Store</span></a>

    <button class="mobile-menu-btn" id="menuBtn" aria-label="Open menu">
      <span></span>
      <span></span>
      <span></span>
    </button>

    <div class="search">
      <input type="text" id="searchInput" placeholder="Search products">
      <button onclick="searchProducts()">Search</button>
    </div>

    <nav id="mainNav"></nav>
  </header>
`;

const mainNav = document.getElementById("mainNav");
const menuBtn = document.getElementById("menuBtn");

function renderNavbar() {
  const user = JSON.parse(localStorage.getItem("user"));

  if (!user) {
    mainNav.innerHTML = `
      <a href="index.html">Home</a>
      <a href="register.html">Register</a>
      <a href="login.html">Login</a>
      <a href="products.html">Products</a>
      <a href="contact.html">Contact</a>
      <a href="cart.html" class="cart">
        Cart <span id="cartCount">0</span>
      </a>
    `;
  } else if (user.role === "admin") {
    mainNav.innerHTML = `
      <a href="index.html">Home</a>
      <a href="products.html">Products</a>
      <a href="admin/dashboard.html">Admin Panel</a>
      <a href="#" onclick="logout()">Logout</a>
    `;
  } else {
    mainNav.innerHTML = `
      <a href="index.html">Home</a>
      <a href="products.html">Products</a>
      <a href="contact.html">Contact</a>
      <a href="profile.html">Profile</a>
      <a href="cart.html" class="cart">
        Cart <span id="cartCount">0</span>
      </a>
      <a href="#" onclick="logout()">Logout</a>
    `;
  }

  updateCartCount();
}

menuBtn.addEventListener("click", () => {
  mainNav.classList.toggle("mobile-open");
  menuBtn.classList.toggle("active");
});

mainNav.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    mainNav.classList.remove("mobile-open");
    menuBtn.classList.remove("active");
  }
});

async function updateCartCount() {
  const user = JSON.parse(localStorage.getItem("user"));
  const count = document.getElementById("cartCount");

  if (!count) return;

  if (!user || !user._id) {
    count.textContent = "0";
    return;
  }

  try {
    const res = await fetch(
      `https://end-pink.vercel.app/api/cart/${user._id}`
    );

    const cartItems = await res.json();
    count.textContent = Array.isArray(cartItems) ? cartItems.length : 0;
  } catch (error) {
    count.textContent = "0";
  }
}

function searchProducts() {
  const input = document.getElementById("searchInput");
  const searchValue = input.value.trim();

  if (!searchValue) {
    showToast("Please enter product name");
    return;
  }

  localStorage.setItem("searchQuery", searchValue);
  window.location.href = "products.html";
}

function logout() {
  localStorage.removeItem("user");
  localStorage.removeItem("token");

  showToast("Logged out successfully");

  setTimeout(() => {
    window.location.href = "login.html";
  }, 1000);
}

function showToast(message) {
  const toast = document.getElementById("toast");

  if (!toast) return;

  toast.innerText = message;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

renderNavbar();