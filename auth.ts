import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,

  secret: process.env.AUTH_SECRET,

  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID || "",
      clientSecret: process.env.AUTH_GOOGLE_SECRET || "",
    }),
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email or Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const emailOrUsername = (credentials?.email as string)?.trim();
        const password = (credentials?.password as string)?.trim();

        if (!emailOrUsername) return null;

        try {
          // Find user by email or username (case insensitive)
          let user = await prisma.user.findFirst({
            where: {
              OR: [
                { email: { equals: emailOrUsername, mode: "insensitive" } },
                { name: { equals: emailOrUsername, mode: "insensitive" } },
              ],
            },
          });

          // If user doesn't exist, return null so they are forced to register/sign-up first
          if (!user) {
            return null;
          }

          // If user exists and has a password, verify it
          if (user.password && password) {
            const isValid = await bcrypt.compare(password, user.password);
            if (!isValid) {
              return null;
            }
          } else {
            // Account has no password set (e.g. legacy Google OAuth account).
            // Direct password claiming at login is blocked to prevent account takeover.
            return null;
          }

          return user;
        } catch (error) {
          console.error("Authorize error:", error);
          return null;
        }
      },
    }),
  ],

  session: {
    strategy: "jwt",
  },

  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google" && user.email) {
        try {
          const existingUser = await prisma.user.findFirst({
            where: {
              email: { equals: user.email, mode: "insensitive" },
            },
          });

          if (!existingUser) {
            await prisma.user.create({
              data: {
                email: user.email,
                name: user.name || user.email.split("@")[0],
                emailVerified: new Date(),
              },
            });
          }
          return true;
        } catch (error) {
          console.error("Google signIn error:", error);
          return false;
        }
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        if (user.email) {
          const dbUser = await prisma.user.findFirst({
            where: {
              email: { equals: user.email, mode: "insensitive" },
            },
            select: { id: true, email: true, name: true },
          });
          if (dbUser) {
            token.id = dbUser.id;
            token.email = dbUser.email;
            token.name = dbUser.name;
            delete token.picture;
            delete token.image;
            return token;
          }
        }
        token.id = user.id;
        token.email = user.email;
        token.name = user.name;
      }
      // Explicitly remove picture/image from token to prevent bloated cookie headers
      delete token.picture;
      delete token.image;
      return token;
    },
    async session({ session, token }) {
      if (token) {
        if (token.email) session.user.email = token.email as string;
        if (token.name) session.user.name = token.name as string;
      }
      return session;
    },
  },

  pages: {
    signIn: "/login",
    error: "/login",
  },
});