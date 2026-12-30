import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { config } from "../config.js";
import { User } from "../models/User.js";

export function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, config.jwtSecret, { algorithm: "HS256", expiresIn: `${config.tokenDays}d` });
}

export const cookieOptions = () => ({
  httpOnly: true, // JavaScript in the page can never read the token
  secure: config.cookieSecure,
  sameSite: config.cookieSameSite,
  path: "/",
});

export function setAuthCookie(res, userId) {
  res.cookie(config.cookieName, signToken(userId), { ...cookieOptions(), maxAge: config.tokenDays * 86400 * 1000 });
}

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[config.cookieName];
  if (!token) return res.status(401).json({ error: "Please sign in." });
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (!mongoose.isValidObjectId(payload.sub)) throw new Error("bad subject");
    const user = await User.findById(payload.sub);
    if (!user) throw new Error("user gone");
    req.user = user;
    next();
  } catch {
    res.clearCookie(config.cookieName, cookieOptions());
    res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
}
