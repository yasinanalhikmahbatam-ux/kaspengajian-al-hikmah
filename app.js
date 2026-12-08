
"use strict";

/* =========================================
   KAS PENGAJIAN AL HIKMAH
   Frontend Application
========================================= */

const $ = id => document.getElementById(id);

let token = "";
let user = null;
let transactions = [];

const money = value =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);

const today = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

const cats = {
  Pemasukan: [
    "Iuran/kontribusi",
    "Infak",
    "Sedekah",
    "Donasi",
    "Bantuan",
    "Lainnya"
  ],
  Pengeluaran: [
    "Konsumsi",
    "Transportasi",
    "Perlengkapan",
    "Santunan",
    "Operasional",
    "Lainnya"
  ]
};

/* =========================================
   UTILITAS
========================================= */

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function fmt(value) {
  const d = new Date(value + "T00:00:00");

  if (isNaN(d)) return value;

  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function toast(message) {
  const el = $("toast");
  if (!el) return;

  el.textContent = message;
  el.classList.add("show");

  setTimeout(() => {
    el.classList.remove("show");
  }, 3500);
}

function setMessage(id, message) {
  const el = $(id);
  if (el) el.textContent = message;
}

/* =========================================
   KONFIGURASI API
========================================= */

function getApiUrl() {
  const url = window.APP_CONFIG?.API_URL;

  if (!url || !url.startsWith("https://script.google.com")) {
    throw new Error(
      "Konfigurasi server tidak ditemukan. Periksa file config.js."
    );
  }

  return url;
}

/* =========================================
   REQUEST GET - JSONP
========================================= */

function api(action, params = {}) {
  return new Promise((resolve, reject) => {
    let apiUrl;

    try {
      apiUrl = getApiUrl();
    } catch (error) {
      reject(error);
      return;
    }

    const callbackName =
      "alhikmah_callback_" + Date.now() + "_" +
      Math.random().toString(36).slice(2);

    const script = document.createElement("script");
    const query = new URLSearchParams({
      ...params,
      action,
      token,
      callback: callbackName,
      _: Date.now()
    });

    let finished = false;
    let timer;

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      delete window[callbackName];
      script.onerror = null;
      script.remove();
    }

    timer = setTimeout(() => {
      finish();
      reject(new Error("Server tidak merespons dalam 30 detik. Periksa koneksi internet."));
    }, 30000);

    window[callbackName] = response => {
      finish();
      if (response && response.ok === true) {
        resolve(response);
      } else {
        reject(new Error(response?.error || "Permintaan ke server gagal."));
      }
    };

    script.onerror = () => {
      finish();
      reject(new Error("Tidak dapat menghubungi server Google Apps Script."));
    };

    script.src = apiUrl + (apiUrl.includes("?") ? "&" : "?") + query.toString();
    document.head.appendChild(script);
  });
}

/* =========================================
   REQUEST POST
========================================= */

function post(data) {
  return new Promise((resolve, reject) => {
    let apiUrl;

    try {
      apiUrl = getApiUrl();
    } catch (error) {
      reject(error);
      return;
    }

    const frame = document.createElement("iframe");
    frame.name = "frame_" + Date.now();
    frame.hidden = true;

    document.body.appendChild(frame);

    const form = document.createElement("form");
    form.method = "POST";
    form.action = apiUrl;
    form.target = frame.name;
    form.hidden = true;

    Object.entries({
      ...data,
      token
    }).forEach(([key, value]) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = key;
      input.value = value ?? "";
      form.appendChild(input);
    });

    document.body.appendChild(form);

    let finished = false;

    const timer = setTimeout(() => {
      finish(false, "Waktu penyimpanan habis.");
    }, 25000);

    function finish(success, message) {
      if (finished) return;
      finished = true;

      clearTimeout(timer);
      window.removeEventListener("message", listener);

      form.remove();
      frame.remove();

      if (success) {
        resolve();
      } else {
        reject(new Error(message || "Gagal menyimpan data."));
      }
    }

    function listener(event) {
      if (event.data?.source !== "alhikmah") return;

      finish(
        event.data.ok,
        event.data.message
      );
    }

    window.addEventListener("message", listener);

    form.submit();
  });
}

/* =========================================
   KATEGORI TRANSAKSI
========================================= */

function setCats() {
  const type = $("type");
  const category = $("category");

  if (!type || !category) return;

  category.innerHTML = cats[type.value]
    .map(item => `<option value="${esc(item)}">${esc(item)}</option>`)
    .join("");
}

/* =========================================
   LOGIN
========================================= */

async function handleLogin(event) {
  event.preventDefault();

  const usernameEl = $("username");
  const passwordEl = $("password");
  const loginEl = $("login");
  const appEl = $("app");

  if (!usernameEl || !passwordEl || !loginEl || !appEl) {
    setMessage("loginMsg", "Elemen halaman login tidak lengkap. Periksa index.html.");
    return;
  }

  const username = usernameEl.value.trim();
  const password = passwordEl.value;

  if (!username || !password) {
    setMessage("loginMsg", "Masukkan username dan password.");
    return;
  }

  setMessage("loginMsg", "Memeriksa akun...");

  const button = event.submitter || $("loginButton");
  if (button) button.disabled = true;

  try {
    const response = await api("login", { username, password });

    if (!response || !response.token || !response.user) {
      throw new Error("Server merespons, tetapi data akun tidak lengkap.");
    }

    token = response.token;
    user = response.user;

    showApp();
    passwordEl.value = "";
    setMessage("loginMsg", "");

    await loadAll();
  } catch (error) {
    token = "";
    user = null;
    loginEl.hidden = false;
    appEl.hidden = true;
    setMessage("loginMsg", error?.message || "Login gagal. Silakan coba lagi.");
  } finally {
    if (button) button.disabled = false;
  }
}

function showApp() {
  const loginEl = $("login");
  const appEl = $("app");
  const whoEl = $("who");
  const userNavEl = $("userNav");

  if (!loginEl || !appEl || !whoEl || !userNavEl || !user) {
    throw new Error("Tampilan aplikasi tidak lengkap. Periksa elemen login, app, who, dan userNav di index.html.");
  }

  loginEl.hidden = true;
  appEl.hidden = false;
  whoEl.textContent = (user.name || user.username || "Pengguna") + " · " + (user.role || "");
  userNavEl.hidden = user.role !== "Admin";

  const usersPage = $("users");
  if (usersPage && user.role !== "Admin") {
    usersPage.classList.remove("active");
  }
}

/* =========================================
   LOGOUT
========================================= */

async function logout() {
  try {
    await api("logout");
  } catch (error) {
    // Sesi lokal tetap diakhiri.
  }

  token = "";
  user = null;
  transactions = [];

  $("app").hidden = true;
  $("login").hidden = false;
  $("password").value = "";

  setMessage("loginMsg", "");
}

/* =========================================
   NAVIGASI
========================================= */

function goto(page) {
  if (page === "users" && user?.role !== "Admin") {
    toast("Hanya admin yang dapat membuka halaman pengguna.");
    return;
  }

  document.querySelectorAll(".nav").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });

  document.querySelectorAll(".page").forEach(section => {
    section.classList.toggle(
      "active",
      section.id === page
    );
  });

  if (page === "reports") {
    makeReport();
  }
}

/* =========================================
   MEMUAT DATA
========================================= */

async function loadAll() {
  try {
    const response = await api("list");

    transactions = response.transactions || [];

    render();

    if (user?.role === "Admin") {
      const usersResponse = await api("users");

      $("userRows").innerHTML =
        (usersResponse.users || [])
          .map(item => `
            <tr>
              <td>${esc(item.name)}</td>
              <td>${esc(item.username)}</td>
              <td>${esc(item.role)}</td>
              <td>Aktif</td>
            </tr>
          `)
          .join("");
    }

  } catch (error) {
    toast(error.message);
  }
}

/* =========================================
   DASHBOARD DAN RIWAYAT
========================================= */

function rowHTML(row, index) {
  const sign =
    row.type === "Pemasukan" ? "+" : "−";

  const color =
    row.type === "Pemasukan" ? "pos" : "neg";

  return `
    <tr>
      <td>${fmt(row.date)}</td>

      <td>
        ${esc(row.type)}
        <span class="tiny">${esc(row.category)}</span>
      </td>

      <td>
        ${esc(row.description)}
        <span class="tiny">${esc(row.recorder || "")}</span>
      </td>

      <td class="right ${color}">
        ${sign} ${money(row.amount)}
      </td>

      <td>
        <button
          class="receipt-btn"
          type="button"
          data-receipt="${index}">
          Kuitansi
        </button>
      </td>
    </tr>
  `;
}

function bindReceiptButtons(container) {
  container.querySelectorAll("[data-receipt]").forEach(button => {
    button.onclick = () => {
      const index = Number(button.dataset.receipt);
      const row = transactions[index];

      if (row) receipt(row);
    };
  });
}

function render() {
  const income = transactions
    .filter(row => row.type === "Pemasukan")
    .reduce((total, row) => total + Number(row.amount || 0), 0);

  const expense = transactions
    .filter(row => row.type === "Pengeluaran")
    .reduce((total, row) => total + Number(row.amount || 0), 0);

  $("balance").textContent = money(income - expense);
  $("income").textContent = money(income);
  $("expense").textContent = money(expense);

  const recent = $("recent");

  recent.innerHTML = transactions
    .slice(0, 8)
    .map(row => rowHTML(row, transactions.indexOf(row)))
    .join("") ||
    '<tr><td colspan="5">Belum ada transaksi.</td></tr>';

  bindReceiptButtons(recent);

  renderRows();
}

function filterRows() {
  const query = $("search").value.toLowerCase();

  return transactions
    .map((row, index) => ({ row, index }))
    .filter(item => {
      const text = [
        item.row.description,
        item.row.category,
        item.row.type
      ].join(" ").toLowerCase();

      return text.includes(query);
    });
}

function renderRows() {
  const rows = $("rows");

  rows.innerHTML = filterRows()
    .map(item => rowHTML(item.row, item.index))
    .join("") ||
    '<tr><td colspan="5">Belum ada transaksi.</td></tr>';

  bindReceiptButtons(rows);
}

/* =========================================
   TAMBAH TRANSAKSI
========================================= */

async function handleTransaction(event) {
  event.preventDefault();

  const button = event.submitter;
  if (button) button.disabled = true;

  setMessage("txMsg", "Menyimpan transaksi...");

  try {
    await post({
      action: "add",
      date: $("date").value,
      type: $("type").value,
      category: $("category").value,
      amount: $("amount").value,
      description: $("description").value.trim()
    });

    $("description").value = "";
    $("amount").value = "";

    setMessage("txMsg", "Transaksi berhasil disimpan.");

    await loadAll();

  } catch (error) {
    setMessage("txMsg", error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

/* =========================================
   KUITANSI
========================================= */

function receipt(row) {
  const win = window.open(
    "",
    "_blank",
    "width=650,height=700"
  );

  if (!win) {
    toast("Izinkan pop-up untuk mencetak kuitansi.");
    return;
  }

  const title =
    row.type === "Pemasukan"
      ? "KUITANSI PEMASUKAN"
      : "KUITANSI PENGELUARAN";

  win.document.write(`
    <!doctype html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Kuitansi Kas AL Hikmah</title>

      <style>
        body {
          font: 14px Arial;
          padding: 35px;
          color: #222;
        }

        .paper {
          max-width: 540px;
          margin: auto;
          border: 1px solid #bbb;
          padding: 28px;
        }

        .center {
          text-align: center;
        }

        h2 {
          margin: 0 0 4px;
        }

        .line {
          border-top: 1px dashed #888;
          margin: 20px 0;
        }

        .row {
          display: flex;
          justify-content: space-between;
          gap: 15px;
          margin: 12px 0;
        }

        .amount {
          font-size: 22px;
          font-weight: bold;
        }

        .sign {
          display: flex;
          justify-content: space-between;
          margin-top: 55px;
          text-align: center;
        }

        .sign div {
          width: 42%;
        }

        @media print {
          button {
            display: none;
          }
        }
      </style>
    </head>

    <body>
      <div class="paper">

        <div class="center">
          <h2>Pengajian AL Hikmah</h2>
          <div>${title}</div>
        </div>

        <div class="line"></div>

        <div class="row">
          <span>No. referensi</span>
          <b>${esc(row.id || "-")}</b>
        </div>

        <div class="row">
          <span>Tanggal</span>
          <b>${esc(fmt(row.date))}</b>
        </div>

        <div class="row">
          <span>Kategori</span>
          <b>${esc(row.category)}</b>
        </div>

        <div class="row">
          <span>Keterangan</span>
          <b>${esc(row.description)}</b>
        </div>

        <div class="line"></div>

        <div class="row">
          <b>Jumlah</b>
          <b class="amount">${money(row.amount)}</b>
        </div>

        <div class="sign">
          <div>
            Penerima / Bendahara
            <br><br><br>
            (....................)
          </div>

          <div>
            Pengurus
            <br><br><br>
            (....................)
          </div>
        </div>

      </div>

      <script>
        window.onload = () => window.print();
      <\/script>

    </body>
    </html>
  `);

  win.document.close();
}

/* =========================================
   LAPORAN KEUANGAN
========================================= */

function makeReport() {
  const from = $("from").value;
  const to = $("to").value;

  if (!from || !to || from > to) {
    setMessage("report", "Periksa rentang tanggal laporan.");
    return;
  }

  const list = transactions.filter(row =>
    row.date >= from && row.date <= to
  );

  const income = list
    .filter(row => row.type === "Pemasukan")
    .reduce((total, row) => total + Number(row.amount || 0), 0);

  const expense = list
    .filter(row => row.type === "Pengeluaran")
    .reduce((total, row) => total + Number(row.amount || 0), 0);

  $("report").innerHTML = `
    <h3>
      LAPORAN KEUANGAN<br>
      PENGAJIAN AL HIKMAH
    </h3>

    <p class="muted">
      Periode ${fmt(from)} s.d. ${fmt(to)}
    </p>

    <div class="report-summary">
      <div>
        Total pemasukan
        <b>${money(income)}</b>
      </div>

      <div>
        Total pengeluaran
        <b>${money(expense)}</b>
      </div>

      <div>
        Selisih periode
        <b>${money(income - expense)}</b>
      </div>
    </div>

    <div class="tablewrap">
      <table>
        <thead>
          <tr>
            <th>Tanggal</th>
            <th>Jenis</th>
            <th>Kategori</th>
            <th>Keterangan</th>
            <th class="right">Nominal</th>
          </tr>
        </thead>

        <tbody>
          ${
            list.map(row => `
              <tr>
                <td>${fmt(row.date)}</td>
                <td>${esc(row.type)}</td>
                <td>${esc(row.category)}</td>
                <td>${esc(row.description)}</td>
                <td class="right">${money(row.amount)}</td>
              </tr>
            `).join("") ||
            '<tr><td colspan="5">Tidak ada transaksi pada periode ini.</td></tr>'
          }
        </tbody>
      </table>
    </div>
  `;
}

/* =========================================
   CETAK / SIMPAN PDF
========================================= */

function printReport() {
  makeReport();
  goto("reports");
  window.print();
}

/* =========================================
   TAMBAH PENGGUNA
========================================= */

async function handleUser(event) {
  event.preventDefault();

  if (user?.role !== "Admin") {
    toast("Hanya admin yang dapat membuat pengguna.");
    return;
  }

  const button = event.submitter;
  if (button) button.disabled = true;

  setMessage("userMsg", "Membuat akun...");

  try {
    await post({
      action: "createUser",
      name: $("newName").value.trim(),
      username: $("newUsername").value.trim(),
      password: $("newPassword").value,
      role: $("newRole").value
    });

    setMessage("userMsg", "Akun berhasil dibuat.");

    $("userForm").reset();

    await loadAll();

  } catch (error) {
    setMessage("userMsg", error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

/* =========================================
   INISIALISASI APLIKASI
========================================= */

function initApp() {
  if (!$("loginForm")) return;

  $("date").value = today();
  $("from").value = new Date().getFullYear() + "-01-01";
  $("to").value = today();

  setCats();

  $("type").addEventListener("change", setCats);

  $("loginForm").addEventListener("submit", handleLogin);
  $("logout").addEventListener("click", logout);

  $("txForm").addEventListener("submit", handleTransaction);
  $("userForm").addEventListener("submit", handleUser);

  $("search").addEventListener("input", renderRows);

  $("generate").addEventListener("click", makeReport);
  $("pdf").addEventListener("click", printReport);

  $("refresh").addEventListener("click", loadAll);

  document.querySelectorAll(".nav").forEach(button => {
    button.addEventListener("click", () => {
      goto(button.dataset.page);
    });
  });

  document.querySelectorAll("[data-goto]").forEach(button => {
    button.addEventListener("click", () => {
      goto(button.dataset.goto);
    });
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .catch(error => {
          console.warn("Service Worker gagal:", error);
        });
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
