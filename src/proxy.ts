import { auth } from "@/lib/auth/server";

const authMiddleware = auth.middleware({
  loginUrl: "/masuk",
  publicRoutes: ["/masuk"],
});

export default authMiddleware;

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/|manifest.webmanifest|sw\\.js|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)",
  ],
};
