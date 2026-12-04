
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET бояд ҳадди ақал 32 аломат бошад.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === "true"
    ? { rejectUnauthorized: false }
    : undefined
});

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || false,
  credentials: true
}));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

const uploadDir = path.join(__dirname, "../public/uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, callback) => callback(null, uploadDir),
  filename: (_, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    callback(null, Date.now() + "-" + require("crypto").randomUUID() + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_, file, callback) => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    callback(null, allowed.includes(file.mimetype));
  }
});

app.use("/uploads", express.static(uploadDir));
app.use(express.static(path.join(__dirname, "../public")));

function createToken(user) {
  return jwt.sign(
    { id: user.id, phone: user.phone },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function setAuthCookie(res, token) {
  res.cookie("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

function authRequired(req, res, next) {
  const token = req.cookies.token ||
    (req.headers.authorization || "").replace(/^Bearer\s+/i, "");

  if (!token) {
    return res.status(401).json({ message: "Аввал ворид шавед." });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Сеанс эътибор надорад." });
  }
}

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, phone, password } = req.body;

    if (!name || !phone || !password || password.length < 6) {
      return res.status(400).json({ message: "Маълумотро дуруст пур кунед." });
    }

    const normalizedPhone = String(phone).replace(/\s/g, "");

    const existing = await pool.query(
      "SELECT id FROM users WHERE phone=$1",
      [normalizedPhone]
    );

    if (existing.rowCount) {
      return res.status(409).json({ message: "Ин рақам аллакай сабт шудааст." });
    }

    const hash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users (name, phone, password_hash)
       VALUES ($1,$2,$3) RETURNING id,name,phone`,
      [name.trim(), normalizedPhone, hash]
    );

    const user = result.rows[0];
    setAuthCookie(res, createToken(user));

    res.status(201).json({ user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Хатои сервер." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { phone, password } = req.body;

    const result = await pool.query(
      "SELECT * FROM users WHERE phone=$1",
      [String(phone || "").replace(/\s/g, "")]
    );

    const user = result.rows[0];

    if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
      return res.status(401).json({ message: "Телефон ё парол нодуруст аст." });
    }

    setAuthCookie(res, createToken(user));

    res.json({
      user: { id: user.id, name: user.name, phone: user.phone }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Хатои сервер." });
  }
});

app.post("/api/auth/logout", (req, res) => {
  res.clearCookie("token");
  res.json({ message: "Шумо баромадед." });
});

app.get("/api/auth/me", authRequired, async (req, res) => {
  const result = await pool.query(
    "SELECT id,name,phone FROM users WHERE id=$1",
    [req.user.id]
  );

  if (!result.rowCount) {
    return res.status(404).json({ message: "Корбар ёфт нашуд." });
  }

  res.json({ user: result.rows[0] });
});

app.get("/api/listings", async (req, res) => {
  try {
    const { q, city, category, sort } = req.query;

    const conditions = ["l.status='active'"];
    const values = [];

    if (q) {
      values.push("%" + String(q).slice(0, 100) + "%");
      conditions.push("(l.title ILIKE $" + values.length +
        " OR l.description ILIKE $" + values.length + ")");
    }

    if (city) {
      values.push(String(city).slice(0, 100));
      conditions.push("l.city=$" + values.length);
    }

    if (category) {
      values.push(String(category).slice(0, 80));
      conditions.push("l.category=$" + values.length);
    }

    const order = sort === "price_asc"
      ? "l.price ASC"
      : sort === "price_desc"
        ? "l.price DESC"
        : "l.created_at DESC";

    const result = await pool.query(
      `SELECT l.id,l.title,l.description,l.price,l.city,
              l.category,l.subcategory,l.images,l.contact_phone,
              l.is_vip,l.created_at
       FROM listings l
       WHERE ${conditions.join(" AND ")}
       ORDER BY l.is_vip DESC, ${order}
       LIMIT 100`,
      values
    );

    res.json({ listings: result.rows });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Хатои гирифтани эълонҳо." });
  }
});

app.post("/api/listings", authRequired, upload.array("photos", 5),
  async (req, res) => {
    const client = await pool.connect();

    try {
      const {
        title, description, price, city,
        category, subcategory, contactPhone
      } = req.body;

      if (!title || !description || !city || !category || !contactPhone ||
          price === undefined || Number(price) < 0 ||
          !Number.isFinite(Number(price))) {
        return res.status(400).json({ message: "Маълумоти эълон нопурра аст." });
      }

      const images = (req.files || []).map(file => "/uploads/" + file.filename);

      const attributes = {};
      for (const [key, value] of Object.entries(req.body)) {
        const match = key.match(/^attributes\[([a-zA-Z0-9_-]+)\]$/);
        if (match) attributes[match[1]] = String(value).slice(0, 200);
      }

      await client.query("BEGIN");

      const countResult = await client.query(
        "SELECT COUNT(*)::int AS count FROM listings WHERE user_id=$1",
        [req.user.id]
      );

      const listingCount = countResult.rows[0].count;
      let paymentId = null;

      if (listingCount >= 3) {
        const payment = await client.query(
          `SELECT id FROM payments
           WHERE user_id=$1 AND status='paid'
             AND purpose='listing_fee'
           ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
          [req.user.id]
        );

        if (!payment.rowCount) {
          await client.query("ROLLBACK");
          return res.status(402).json({
            paymentRequired: true,
            amount: 50,
            message: "Барои эълони нав 50 сомонӣ пардохт лозим аст."
          });
        }

        paymentId = payment.rows[0].id;

        await client.query(
          "UPDATE payments SET status='used' WHERE id=$1",
          [paymentId]
        );
      }

      const result = await client.query(
        `INSERT INTO listings
         (user_id,title,description,price,city,category,subcategory,
          images,contact_phone,attributes,status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active')
         RETURNING *`,
        [
          req.user.id, title.trim(), description.trim(),
          Number(price), city, category, subcategory || null,
          JSON.stringify(images), contactPhone, JSON.stringify(attributes)
        ]
      );

      await client.query("COMMIT");
      res.status(201).json({ listing: result.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error(error);
      res.status(500).json({ message: "Нашри эълон муваффақ нашуд." });
    } finally {
      client.release();
    }
  }
);

// Дархости пешбарии эълон ба Instagram ё WhatsApp.
// Ин endpoint худ аз худ дар шабакаҳои иҷтимоӣ нашр намекунад.
app.post("/api/promotions", authRequired, async (req, res) => {
  try {
    const { listingId, platform } = req.body;

    if (!["instagram", "whatsapp"].includes(platform)) {
      return res.status(400).json({ message: "Платформа нодуруст аст." });
    }

    const listing = await pool.query(
      "SELECT id FROM listings WHERE id=$1 AND user_id=$2",
      [listingId, req.user.id]
    );

    if (!listing.rowCount) {
      return res.status(404).json({ message: "Эълон ёфт нашуд." });
    }

    const result = await pool.query(
      `INSERT INTO promotion_requests (user_id,listing_id,platform,status)
       VALUES ($1,$2,$3,'pending') RETURNING id`,
      [req.user.id, listingId, platform]
    );

    res.status(201).json({
      requestId: result.rows[0].id,
      message: "Дархости пешбарӣ қабул шуд. Пардохт ва тасдиқ лозим аст."
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Хатои сервер." });
  }
});

app.get("/api/health", (_, res) => {
  res.json({ status: "ok" });
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ message: "Мушкил дар боркунии суратҳо." });
  }
  console.error(error);
  res.status(500).json({ message: "Хатои дохилии сервер." });
});

app.listen(PORT, () => {
  console.log("Toj-bozor server running on port " + PORT);
});
