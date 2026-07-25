# Bloom Blossom - Boutique Ecommerce Platform

Welcome to the **Bloom Blossom** repository. This is a full-stack e-commerce web application built for a handmade bouquet and gifting boutique based in Thane, India. It offers a rich, beautiful, and secure shopping experience utilizing modern web technologies.

## 🚀 Features & What is Made
- **Storefront**: A dynamic, responsive catalog featuring product listings, detailed product views, and category filtering.
- **Cart System**: A drawer-based, global context-driven shopping cart that securely stores user intent before checkout.
- **Customer Authentication**: Secure, OTP-based phone authentication using Firebase (no email/password required).
- **Checkout Flow**: Integrated order processing that creates validated orders in MongoDB only after the user has been securely authenticated.
- **Admin Dashboard**: A protected internal dashboard for managing products, categories, orders, site settings, and content. It uses a secure, single-password authentication flow utilizing HMAC-signed `httpOnly` cookies.
- **Dynamic Content & Images**: Products, categories, and site configuration are manageable from the admin UI, with media assets seamlessly hosted via Cloudinary.

## 📦 Tech Stack
### Frontend
- **Framework**: [Next.js (App Router)](https://nextjs.org/) using React 19.
- **Language**: TypeScript for end-to-end type safety.
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) with an extensive design system, enriched by [shadcn/ui](https://ui.shadcn.com/) primitives.
- **Animations**: [Framer Motion](https://www.framer.com/motion/) for smooth, engaging micro-interactions.

### Backend & API
- **API Architecture**: Next.js Serverless Route Handlers (`/api/*`) and React Server Actions (`app/admin/actions.ts`).
- **Database**: [MongoDB](https://www.mongodb.com/) via Mongoose for structured, scalable product and order management.
- **Customer Auth**: [Firebase Auth](https://firebase.google.com/products/auth) (Phone OTP validation).
- **Admin Auth**: Custom JWT-style HMAC signature checking over `httpOnly` cookies.
- **Image Storage**: [Cloudinary](https://cloudinary.com/).

## 🧩 Key Components
- **`AuthModal`**: A robust, reusable Firebase Recaptcha integration that captures phone numbers, requests OTPs, and issues secure session tokens to the Next.js API.
- **`CartProvider` / `CartDrawer`**: Global context and a unified UI for users to seamlessly review their shopping cart from anywhere on the site.
- **`FloatingWhatsApp`**: A sticky, animated call-to-action button anchored to the device's safe area to encourage direct customer inquiries.

## 🔌 API Documentation & Structure
The backend logic is tightly integrated into the Next.js framework:
- **`POST /api/auth/verify`**: Validates a Firebase ID Token issued by the client after successful OTP validation. It creates an `httpOnly` session cookie on the server, ensuring future requests and checkouts are securely attributed to the user.
- **`POST /api/checkout`**: Receives cart items and shipping details. It strictly verifies the customer's session cookie before committing an `Order` document to MongoDB.
- **Server Actions (`app/admin/actions.ts`)**: Used heavily in the admin dashboard for creating products, updating categories, and updating order statuses without needing manual API endpoints.

## 🛡️ Security Architecture
This platform has been designed with strong web security principles to protect both customer data and administrative access:
- **Authentication & Sessions**: All login sessions (Customer and Admin) use strict `httpOnly` cookies, making them completely immune to XSS (Cross-Site Scripting) attacks. They also utilize `SameSite: 'lax'/'strict'` to prevent CSRF attacks.
- **Rate-Limiting**: The Admin Login form is heavily protected against brute-force password guessing by IP-based rate limiting (maximum 5 attempts per 5 minutes per IP).
- **Environment Separation**: Public keys and private secrets are strictly separated. Critical secrets (`MONGODB_URI`, `SESSION_SECRET`, `ADMIN_PASSWORD_HASH`) are completely hidden from the client bundle.
- **Server Actions**: Every administrative Server Action directly validates the admin's authentication cookie before processing, ensuring that administrative data mutations cannot be triggered unauthenticated via direct API requests.

## 🔑 Environment Variables
To run this project locally, you must create a `.env` file at the root of the project. **Never commit this file to version control.**

```env
# MongoDB Database
MONGODB_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/bloom-blossom?retryWrites=true&w=majority

# Admin Authentication
# IMPORTANT: The default fallback password is 'bloomblossom'. 
# To change it, generate a bcrypt hash of your new password and paste it here:
ADMIN_PASSWORD_HASH=         # e.g., $2a$10$YourGeneratedBcryptHashHere
SESSION_SECRET=              # A highly secure random string used to sign admin & customer cookies

# Cloudinary (Image Hosting)
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# Firebase Client (Customer Auth)
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

# Firebase Admin (Server-side Token Verification)
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

## 🛠️ How to Start the Project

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

5. **Build for Production**:
   ```bash
   npm run build
   npm run start
   ```

## 🚀 Deployment Guide
This project is a full-stack Next.js application, which means the frontend and backend are deployed together. The easiest and recommended platform for deployment is **Vercel**.

### Step 1: Prepare External Services (APIs Required)
Before deploying, you must set up the following free-tier services to get your API keys:
1. **MongoDB Atlas (Database)**: 
   - Create a free cluster at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
   - Create a database user and allow network access from anywhere (`0.0.0.0/0`).
   - Copy your connection string to use as the `MONGODB_URI`.
2. **Firebase (Authentication)**:
   - Create a project at the [Firebase Console](https://console.firebase.google.com/).
   - Enable **Phone Authentication** in the Build > Authentication > Sign-in method tab.
   - Register a web app to get the Client SDK keys (`NEXT_PUBLIC_FIREBASE_*`).
   - Go to Project Settings > Service Accounts and generate a new private key for the Admin SDK (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`).
3. **Cloudinary (Image Hosting)**:
   - Create a free account at [Cloudinary](https://cloudinary.com/).
   - Copy your Cloud Name, API Key, and API Secret from the dashboard.
4. **Security Secrets**:
   - Generate a strong random string for `SESSION_SECRET` (e.g., by running `openssl rand -base64 32`).
   - Generate a bcrypt hash for your admin dashboard password (`ADMIN_PASSWORD_HASH`).

### Step 2: Deploy to Vercel
1. Push your code to a GitHub repository.
2. Log in to [Vercel](https://vercel.com/) and click **Add New... > Project**.
3. Import your GitHub repository.
4. In the **Environment Variables** section of the Vercel deployment screen, carefully add every variable listed in the section above. 
   - *Note: Ensure your `FIREBASE_PRIVATE_KEY` is formatted correctly.*
5. Click **Deploy**. Vercel will automatically build the Next.js app and deploy both your frontend UI and serverless backend API globally.

## 🚧 Future Steps & Recommendations
- **Payment Gateway Integration**: Currently, checkout creates the order in the database. A system like Razorpay or Stripe should be integrated into `/api/checkout` to handle live payments.
- **SMS/Email Notifications**: Integrate a service (e.g., Twilio or Resend) to alert the store owners and customers when an order status changes via the Admin Dashboard.
