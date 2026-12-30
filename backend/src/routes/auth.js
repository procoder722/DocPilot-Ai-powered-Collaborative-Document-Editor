import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { User, publicUser } from "../models/User.js";
import { registerSchema, loginSchema } from "../schemas.js";
import { setAuthCookie, requireAuth, cookieOptions } from "../middleware/auth.js";
import { config } from "../config.js";

const COST = process.env.NODE_ENV === "test" ? 4 : 12;
// Compared against when the email is unknown, so "no such user" and "wrong password" take the same time.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-1", COST);

const firstIssue = (err) => err.issues?.[0]?.message ?? "Invalid input.";

export function authRouter(limits = config.limits) {
  const r = Router();
  const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: limits.auth, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Try again in a few minutes." } });

  r.post("/register", authRateLimit, async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: firstIssue(parsed.error) });
    const { name, email, password } = parsed.data;
    try {
      const user = await User.create({ name: name ?? "", email, passwordHash: await bcrypt.hash(password, COST) });
      setAuthCookie(res, user._id);
      res.status(201).json({ user: publicUser(user) });
    } catch (err) {
      if (err?.code === 11000) return res.status(409).json({ error: "An account with that email already exists." });
      throw err;
    }
  });

  r.post("/login", authRateLimit, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: firstIssue(parsed.error) });
    const { email, password } = parsed.data;
    const user = await User.findOne({ email }).select("+passwordHash");
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ error: "Incorrect email or password." });
    setAuthCookie(res, user._id);
    res.json({ user: publicUser(user) });
  });

  r.post("/logout", (req, res) => {
    res.clearCookie(config.cookieName, cookieOptions());
    res.json({ ok: true });
  });

  r.get("/me", requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));
  return r;
}
