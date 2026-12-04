
const API = "/api";

const categories = {
  "real-estate": ["Хона", "Квартира", "Замин", "Иҷораи хона", "Бинои тиҷоратӣ"],
  cars: ["Седан", "SUV", "Хэтчбек", "Микроавтобус", "Мошини боркаш"],
  "auto-parts": ["Муҳаррик", "Шина", "Диск", "Қисмҳои кузов", "Равған ва филтр"],
  electronics: ["Телефон", "Ноутбук", "Компютер", "Телевизор", "Техникаи маишӣ"],
  jobs: ["Ҷустуҷӯи кор", "Пешниҳоди кор", "Сохтмон", "Нақлиёт", "Омӯзиш"],
  clothing: ["Либоси мардона", "Либоси занона", "Либоси кӯдакона", "Пойафзол"],
  tourism: ["Меҳмонхона", "Хона барои истироҳат", "Саёҳат", "Осорхона"],
  business: ["Фурӯши бизнес", "Иҷораи бизнес", "Шарикӣ"],
  gifts: ["Тӯҳфа", "Соат", "Заргарӣ", "Сувенир"],
  animals: ["Гӯсфанд", "Гов", "Асп", "Буз", "Ҳайвоноти хонагӣ"],
  other: ["Дигар"]
};

const $ = (selector) => document.querySelector(selector);

let currentUser = null;
let selectedCategory = "";
let selectedImages = [];

function showMessage(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.style.color = isError ? "#c0392b" : "#087f5b";
}

async function apiRequest(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(options.headers || {})
    },
    credentials: "same-origin"
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Хато рӯй дод");
  }

  return data;
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("hidden");
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add("hidden");
}

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => closeModal(button.dataset.close));
});

document.querySelectorAll(".modal").forEach(modal => {
  modal.addEventListener("click", event => {
    if (event.target === modal) modal.classList.add("hidden");
  });
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    document.querySelectorAll(".modal").forEach(modal => modal.classList.add("hidden"));
  }
});

function updateHeader() {
  $("#loginBtn")?.classList.toggle("hidden", !!currentUser);
  $("#logoutBtn")?.classList.toggle("hidden", !currentUser);
  $("#addListingBtn").textContent = currentUser ? "+ Эълон додан" : "+ Эълон додан";
}

function setAuthTab(tab) {
  document.querySelectorAll(".auth-tab").forEach(button => {
    button.classList.toggle("active", button.dataset.authTab === tab);
  });

  $("#loginForm").classList.toggle("hidden", tab !== "login");
  $("#registerForm").classList.toggle("hidden", tab !== "register");
  $("#authTitle").textContent = tab === "login" ? "Ворид шудан" : "Бақайдгирӣ";
  showMessage($("#authMessage"), "");
}

document.querySelectorAll("[data-auth-tab]").forEach(button => {
  button.addEventListener("click", () => setAuthTab(button.dataset.authTab));
});

$("#loginBtn")?.addEventListener("click", () => {
  setAuthTab("login");
  openModal("authModal");
});

$("#logoutBtn")?.addEventListener("click", async () => {
  try {
    await apiRequest("/auth/logout", { method: "POST" });
    currentUser = null;
    updateHeader();
    await loadListings();
  } catch (error) {
    alert(error.message);
  }
});

$("#addListingBtn")?.addEventListener("click", () => {
  if (!currentUser) {
    setAuthTab("register");
    openModal("authModal");
    showMessage($("#authMessage"), "Барои нашри эълон аввал сабти ном кунед.");
    return;
  }
  openModal("listingModal");
});

$("#loginForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);

  try {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(form))
    });

    currentUser = data.user;
    updateHeader();
    closeModal("authModal");
    event.currentTarget.reset();
    await loadListings();
  } catch (error) {
    showMessage($("#authMessage"), error.message, true);
  }
});

$("#registerForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);

  try {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(form))
    });

    currentUser = data.user;
    updateHeader();
    closeModal("authModal");
    event.currentTarget.reset();
    await loadListings();
  } catch (error) {
    showMessage($("#authMessage"), error.message, true);
  }
});

function updateSubcategories(category) {
  const select = $("#listingSubcategory");
  select.innerHTML = '<option value="">Интихоб кунед</option>';

  (categories[category] || []).forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });

  renderCategoryFields(category);
}

function renderCategoryFields(category) {
  const container = $("#categoryFields");
  container.innerHTML = "";

  const fields = {
    cars: [
      ["brand", "Маркаи мошин", "text"],
      ["model", "Модел", "text"],
      ["year", "Соли барориш", "number"],
      ["mileage", "Пробег (км)", "number"]
    ],
    "real-estate": [
      ["area", "Масоҳат (м²)", "number"],
      ["rooms", "Шумораи ҳуҷраҳо", "number"]
    ],
    electronics: [
      ["brand", "Бренд", "text"],
      ["condition", "Ҳолат", "text"]
    ],
    clothing: [
      ["size", "Андоза", "text"],
      ["gender", "Барои кӣ?", "text"]
    ]
  };

  (fields[category] || []).forEach(([name, label, type]) => {
    const wrapper = document.createElement("div");
    wrapper.className = "form-field";

    const caption = document.createElement("label");
    caption.textContent = label;

    const input = document.createElement("input");
    input.name = "attributes[" + name + "]";
    input.type = type;

    if (type === "number") input.min = "0";

    wrapper.append(caption, input);
    container.appendChild(wrapper);
  });
}

$("#listingCategory")?.addEventListener("change", event => {
  selectedCategory = event.target.value;
  updateSubcategories(selectedCategory);
});

$("#listingImages")?.addEventListener("change", event => {
  selectedImages = Array.from(event.target.files || []).slice(0, 5);
  const preview = $("#imagePreview");
  preview.innerHTML = "";

  selectedImages.forEach(file => {
    if (!file.type.startsWith("image/")) return;
    const image = document.createElement("img");
    image.src = URL.createObjectURL(file);
    image.alt = "Пешнамоиши сурат";
    preview.appendChild(image);
  });
});

async function loadListings() {
  const params = new URLSearchParams();

  const query = $("#searchInput")?.value.trim();
  const city = $("#searchCity")?.value;
  const sort = $("#sortListings")?.value;

  if (query) params.set("q", query);
  if (city) params.set("city", city);
  if (selectedCategory) params.set("category", selectedCategory);
  if (sort) params.set("sort", sort);

  const grid = $("#listingsGrid");
  grid.innerHTML = '<div class="empty-state">Боргир шуда истодааст...</div>';

  try {
    const data = await apiRequest("/listings?" + params.toString());
    renderListings(data.listings || []);
  } catch (error) {
    grid.innerHTML = "";
    showMessage($("#listingsMessage"), error.message, true);
  }
}

function renderListings(listings) {
  const grid = $("#listingsGrid");
  grid.innerHTML = "";

  if (!listings.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <span>📭</span>
        <h3>Эълон ёфт нашуд</h3>
        <p>Ҷустуҷӯи дигарро санҷед.</p>
      </div>`;
    return;
  }

  listings.forEach(item => {
    const card = document.createElement("article");
    card.className = "listing-card";

    const image = document.createElement("img");
    image.className = "listing-image";
    image.alt = item.title || "Эълон";
    image.src = item.images?.[0] || "/placeholder.png";
    image.onerror = () => { image.src = "/placeholder.png"; };

    const info = document.createElement("div");
    info.className = "listing-info";

    const title = document.createElement("h3");
    title.textContent = item.title;

    const price = document.createElement("div");
    price.className = "listing-price";
    price.textContent = Number(item.price).toLocaleString("tg-TJ") + " сомонӣ";

    const city = document.createElement("div");
    city.className = "listing-meta";
    city.textContent = item.city || "";

    const phone = document.createElement("a");
    phone.className = "listing-meta";
    phone.href = "tel:" + item.contact_phone;
    phone.textContent = "☎ " + (item.contact_phone || "Телефон нест");

    if (item.is_vip) {
      const vip = document.createElement("div");
      vip.className = "vip-label";
      vip.textContent = "★ VIP";
      info.appendChild(vip);
    }

    info.append(title, price, city, phone);
    card.append(image, info);
    grid.appendChild(card);
  });
}

$("#searchForm")?.addEventListener("submit", event => {
  event.preventDefault();
  selectedCategory = "";
  loadListings();
});

$("#sortListings")?.addEventListener("change", loadListings);

document.querySelectorAll("[data-category]").forEach(button => {
  button.addEventListener("click", () => {
    selectedCategory = button.dataset.category;
    loadListings();
    document.querySelector("#listings").scrollIntoView({ behavior: "smooth" });
  });
});

$("#listingForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const form = event.currentTarget;
  const formData = new FormData(form);

  selectedImages.forEach(file => formData.append("photos", file));

  try {
    const data = await apiRequest("/listings", {
      method: "POST",
      body: formData
    });

    if (data.paymentRequired) {
      closeModal("listingModal");
      $("#paymentDetails").textContent =
        "Барои идома " + data.amount + " сомонӣ пардохт лозим аст. " +
        "Рақами дархост: " + data.paymentId;
      openModal("paymentModal");
      return;
    }

    closeModal("listingModal");
    form.reset();
    selectedImages = [];
    $("#imagePreview").innerHTML = "";
    showMessage($("#listingsMessage"), "Эълон бомуваффақият нашр шуд.");
    await loadListings();
  } catch (error) {
    showMessage($("#listingMessage"), error.message, true);
  }
});

$("#paymentCloseBtn")?.addEventListener("click", () => closeModal("paymentModal"));

async function checkSession() {
  try {
    const data = await apiRequest("/auth/me");
    currentUser = data.user;
  } catch {
    currentUser = null;
  }
  updateHeader();
}

$("#currentYear").textContent = new Date().getFullYear();

(async function init() {
  await checkSession();
  await loadListings();
})();
