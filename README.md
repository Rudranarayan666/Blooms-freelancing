# Bloom Blossom - Boutique Ecommerce Platform

Welcome to the **Bloom Blossom** repository. This is a full-stack e-commerce web application built for a handmade bouquet and gifting boutique based in Thane, India. It offers a rich, beautiful, and secure shopping experience utilizing modern web technologies.

## 🚀 Recent Premium Updates
- **Enhanced Mobile Responsiveness:** The UI has been heavily optimized for mobile devices, featuring a sleek 1-column product grid, streamlined WhatsApp inquiry buttons, and a flawless off-canvas menu.
- **Premium Animations:** Integrated `framer-motion` for buttery-smooth scroll reveal animations and a dynamic `SkyParticles` background effect on the landing page, giving the site a luxury boutique feel.
- **Simplified Security Setup:** We've introduced a local `hash-password.js` script to make it incredibly easy for team members to securely hash their admin passwords without relying on external tools.

## 📦 Tech Stack
### Frontend
- **Framework**: [Next.js (App Router)](https://nextjs.org/) using React 19.
- **Language**: TypeScript for end-to-end type safety.
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) with an extensive design system, enriched by [shadcn/ui](https://ui.shadcn.com/) primitives.
- **Animations**: [Framer Motion](https://www.framer.com/motion/) for smooth, engaging micro-interactions.

### Backend & API
- **API Architecture**: Next.js Serverless Route Handlers (`/api/*`) and React Server Actions (`app/admin/actions.ts`).
- **Database**: [MongoDB](https://www.mongodb.com/) via Mongoose for structured, scalable product and order management.
- **Customer Auth**: [Firebase Auth](https://firebase.google.com/products/auth) (Phone OTP validation).
- **Admin Auth**: Custom JWT-style HMAC signature checking over `httpOnly` cookies.
- **Image Storage**: [Cloudinary](https://cloudinary.com/).

## 🔑 Environment Variables Setup
To run this project locally, you must create a `.env` file at the root of the project. **Never commit this file to version control.**

```env
# MongoDB Configuration
MONGODB_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/bloom-blossom?retryWrites=true&w=majority

# Firebase Client Configuration (Next.js Public)
# (Get this by registering a Web App in your Firebase Console)
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

# Firebase Admin Configuration
# (Get this from Firebase Console -> Project Settings -> Service Accounts -> Generate new private key)
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"

# Cloudinary Configuration
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# App Security
SESSION_SECRET=my-super-secret-key-123    # Generate a long, random string
ADMIN_PASSWORD_HASH=                      # Generate this using the script below
```

### How to set your Admin Password
Do not store your admin password in plain text! We use bcrypt to hash it.
1. Open your terminal in the project folder.
2. Run this command with your desired password:
   ```bash
   node hash-password.js MySecretPassword123
   ```
3. Copy the hash it spits out (it starts with `$2`) and paste it into `ADMIN_PASSWORD_HASH=` in your `.env` file.
*(Note: The default password for the staging environment is `admin123`)*

⚠️ **Security Warning regarding Firebase JSON files:** When you download your Firebase Admin credentials, it gives you a `.json` file. We have already added rules to `.gitignore` to prevent these from being uploaded to GitHub. Once you copy the `client_email` and `private_key` from that JSON file into your `.env`, **delete the JSON file from your computer entirely.**

## 🛠️ How to Start the Project locally

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Rudranarayan666/Blooms-freelancing.git
   cd Blooms-freelancing
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Create a `.env` file in the root directory and populate it with the keys outlined above.

4. **Run the Development Server**:
   ```bash
   npm run dev
   ```
   The site will be accessible at `http://localhost:3000`.

## 🚀 Deployment Guide
This project is a full-stack Next.js application, which means the frontend and backend are deployed together. The easiest and recommended platform for deployment is **Vercel**.

1. Push your code to a GitHub repository.
2. Log in to [Vercel](https://vercel.com/) and click **Add New... > Project**.
3. Import your GitHub repository.
4. In the **Environment Variables** section of the Vercel deployment screen, carefully add every variable listed in the `.env` section above. 
   - *Crucial Step: Ensure your `FIREBASE_PRIVATE_KEY` is wrapped in double quotes so the `\n` line breaks are parsed correctly.*
5. Click **Deploy**. Vercel will automatically build the Next.js app and deploy both your frontend UI and serverless backend API globally.

 
