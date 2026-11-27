require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === "production";
const db = new Database(path.join(__dirname, "data", "hn.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
 premium_expires_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS payments (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount INTEGER NOT NULL,
 method TEXT NOT NULL DEFAULT 'MVola',
 reference TEXT NOT NULL,
 sender_phone TEXT,
 note TEXT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_at TEXT,
 reviewed_by INTEGER REFERENCES users(id),
 admin_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
`);

function ensureAdmin() {
 const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
 const password = process.env.ADMIN_PASSWORD || "";
 if (!email || password.length < 12 || password.includes("CHANGE_THIS")) {
   console.warn("ADMIN NOT SEEDED: set ADMIN_EMAIL and a strong ADMIN_PASSWORD (12+ chars) in .env");
   return;
 }
 const existing = db.prepare("SELECT id, role FROM users WHERE email=?").get(email);
 if (!existing) {
   const hash = bcrypt.hashSync(password, 12);
   db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin')")
     .run("Administrateur HN", email, hash);
   console.log("Initial admin account created:", email);
 } else if (existing.role !== "admin") {
   db.prepare("UPDATE users SET role='admin' WHERE id=?").run(existing.id);
 }
}
ensureAdmin();

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({limit:"30kb"}));
app.use(cookieParser());
app.use(express.static(path.join(__dirname,"public")));

const authLimiter = rateLimit({windowMs:15*60*1000, limit:20, standardHeaders:true, legacyHeaders:false});
const paymentLimiter = rateLimit({windowMs:60*60*1000, limit:10, standardHeaders:true, legacyHeaders:false});

function signToken(user) {
 const payload = {id:user.id, role:user.role, exp:Math.floor(Date.now()/1000)+60*60*24*7};
 const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
 const sig = crypto.createHmac("sha256", process.env.SESSION_SECRET || "dev-only-change-me").update(body).digest("base64url");
 return body+"."+sig;
}
function verifyToken(token) {
 try {
  const [body,sig] = (token||"").split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", process.env.SESSION_SECRET || "dev-only-change-me").update(body).digest();
  const actual = Buffer.from(sig,"base64url");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual,expected)) return null;
  const p = JSON.parse(Buffer.from(body,"base64url").toString());
  if (!p.exp || p.exp < Date.now()/1000) return null;
  return p;
 } catch { return null; }
}
function setAuthCookie(res,user) {
 res.cookie("hn_session",signToken(user),{
  httpOnly:true, secure:isProd, sameSite:"lax", path:"/", maxAge:7*24*60*60*1000
 });
}
function requireAuth(req,res,next) {
 const payload=verifyToken(req.cookies.hn_session);
 if (!payload) return res.status(401).json({error:"Mila miditra amin'ny kaonty."});
 const user=db.prepare("SELECT id,name,email,role,premium_expires_at,created_at FROM users WHERE id=?").get(payload.id);
 if (!user) return res.status(401).json({error:"Tsy hita ny kaonty."});
 req.user=user; next();
}
function requireAdmin(req,res,next) {
 requireAuth(req,res,()=>{
  if(req.user.role!=="admin") return res.status(403).json({error:"Tsy mahazo miditra amin'ity pejy ity ianao."});
  next();
 });
}
function validEmail(email){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||"");}

app.get("/api/health",(req,res)=>res.json({ok:true,app:"HEVITRY NY NOFY"}));

app.post("/api/auth/register",authLimiter,async(req,res)=>{
 const {name,email,password}=req.body||{};
 if(!name||name.trim().length<2) return res.status(400).json({error:"Ampidiro ny anaranao."});
 if(!validEmail(email)) return res.status(400).json({error:"Adiresy mailaka tsy marina."});
 if(typeof password!=="string"||password.length<8) return res.status(400).json({error:"Teny miafina 8 tarehintsoratra farafahakeliny."});
 try {
  const hash=await bcrypt.hash(password,12);
  const info=db.prepare("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)").run(name.trim(),email.trim().toLowerCase(),hash);
  const user=db.prepare("SELECT id,name,email,role,premium_expires_at,created_at FROM users WHERE id=?").get(info.lastInsertRowid);
  setAuthCookie(res,user); res.status(201).json({user});
 } catch(e) {
  if(String(e.message).includes("UNIQUE")) return res.status(409).json({error:"Efa misy kaonty amin'io mailaka io."});
  console.error(e); res.status(500).json({error:"Nisy olana teo amin'ny serveur."});
 }
});
app.post("/api/auth/login",authLimiter,async(req,res)=>{
 const {email,password}=req.body||{};
 const user=db.prepare("SELECT * FROM users WHERE email=? COLLATE NOCASE").get(String(email||"").trim());
 if(!user || !(await bcrypt.compare(String(password||""),user.password_hash))) return res.status(401).json({error:"Diso ny mailaka na teny miafina."});
 const safe={id:user.id,name:user.name,email:user.email,role:user.role,premium_expires_at:user.premium_expires_at,created_at:user.created_at};
 setAuthCookie(res,safe); res.json({user:safe});
});
app.post("/api/auth/logout",(req,res)=>{res.clearCookie("hn_session",{path:"/",sameSite:"lax",secure:isProd});res.json({ok:true});});
app.get("/api/me",requireAuth,(req,res)=>res.json({user:req.user}));

app.post("/api/payments",requireAuth,paymentLimiter,(req,res)=>{
 const {reference,senderPhone,note}=req.body||{};
 const ref=String(reference||"").trim();
 if(ref.length<4||ref.length>100) return res.status(400).json({error:"Ampidiro ny référence MVola marina."});
 const amount=Number(process.env.PREMIUM_PRICE_ARIARY||3000);
 try {
  const info=db.prepare("INSERT INTO payments(user_id,amount,reference,sender_phone,note) VALUES(?,?,?,?,?)")
   .run(req.user.id,amount,ref,String(senderPhone||"").trim().slice(0,30),String(note||"").trim().slice(0,500));
  res.status(201).json({message:"Voaray ny fangatahana. Miandry fanamarinana ataon'ny administrateur.",paymentId:info.lastInsertRowid});
 } catch(e){console.error(e);res.status(500).json({error:"Tsy voatahiry ny fangatahana."});}
});
app.get("/api/payments/mine",requireAuth,(req,res)=>{
 const rows=db.prepare("SELECT id,amount,method,reference,status,submitted_at,reviewed_at,admin_note FROM payments WHERE user_id=? ORDER BY id DESC").all(req.user.id);
 res.json({payments:rows});
});

app.get("/api/admin/summary",requireAdmin,(req,res)=>{
 const users=db.prepare("SELECT COUNT(*) n FROM users WHERE role='user'").get().n;
 const pending=db.prepare("SELECT COUNT(*) n FROM payments WHERE status='pending'").get().n;
 const active=db.prepare("SELECT COUNT(*) n FROM users WHERE premium_expires_at IS NOT NULL AND datetime(premium_expires_at)>datetime('now')").get().n;
 res.json({users,pending,activePremium:active});
});
app.get("/api/admin/users",requireAdmin,(req,res)=>{
 const rows=db.prepare(`SELECT u.id,u.name,u.email,u.role,u.created_at,u.premium_expires_at,
 (SELECT COUNT(*) FROM payments p WHERE p.user_id=u.id) payment_count
 FROM users u ORDER BY u.created_at DESC LIMIT 500`).all();
 res.json({users:rows});
});
app.get("/api/admin/payments",requireAdmin,(req,res)=>{
 const rows=db.prepare(`SELECT p.*,u.name user_name,u.email user_email FROM payments p
 JOIN users u ON u.id=p.user_id ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END,p.id DESC LIMIT 500`).all();
 res.json({payments:rows});
});
app.post("/api/admin/payments/:id/review",requireAdmin,(req,res)=>{
 const id=Number(req.params.id),{decision,note}=req.body||{};
 if(!Number.isInteger(id)||!["approve","reject"].includes(decision)) return res.status(400).json({error:"Fanapahan-kevitra tsy marina."});
 const payment=db.prepare("SELECT * FROM payments WHERE id=?").get(id);
 if(!payment) return res.status(404).json({error:"Tsy hita ny fandoavana."});
 if(payment.status!=="pending") return res.status(409).json({error:"Efa nodinihina ity fandoavana ity."});
 const tx=db.transaction(()=>{
  db.prepare("UPDATE payments SET status=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=?,admin_note=? WHERE id=?")
   .run(decision==="approve"?"approved":"rejected",req.user.id,String(note||"").slice(0,500),id);
  if(decision==="approve"){
   const current=db.prepare("SELECT premium_expires_at FROM users WHERE id=?").get(payment.user_id);
   const now=new Date();
   const old=current.premium_expires_at?new Date(current.premium_expires_at):null;
   const start=old&&old>now?old:now;
   const expiry=new Date(start); expiry.setMonth(expiry.getMonth()+1);
   db.prepare("UPDATE users SET premium_expires_at=? WHERE id=?").run(expiry.toISOString(),payment.user_id);
  }
 });
 tx(); res.json({ok:true,status:decision==="approve"?"approved":"rejected"});
});

app.get("/admin",(req,res)=>res.sendFile(path.join(__dirname,"public","admin.html")));
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Erreur serveur."});});
app.listen(PORT,()=>console.log(`HN server listening on http://localhost:${PORT}`));
