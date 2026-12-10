# Student Management System – Mini School ERP (Next.js + Supabase)

A single-server **Next.js (App Router)** + **Supabase** + **Bootstrap 5** web application to manage school students, teachers, classes, daily attendance, fee payments, and examination results.

## Features

1. **Admin Login & Logout**: Signed HTTP-only cookie sessions (`erp_session`) with PBKDF2-SHA256 password verification and route protection.
2. **Dashboard**: Live Supabase counts for Total Students, Total Teachers, Total Classes, Present Today, Absent Today, and Pending Fees, plus recent registrations and quick navigation.
3. **Student Management**: Add, view, edit, delete, search (by name or admission number), and filter students by class.
4. **Teacher Management**: Add, view, edit, delete, and search teachers with unique Teacher ID validation.
5. **Class & Section Management**: Create, edit, and delete classes (preventing deletion when students are still assigned).
6. **Attendance Management**: Mark or update daily attendance by class and date without duplicate student-date entries, and view attendance logs.
7. **Fee Management**: Record and search fee payments with automatic `Due Amount = Total Fee - Paid Amount` calculation.
8. **Examination & Result Management**: Enter subject marks (`Obtained Marks <= Maximum Marks`) and view student percentage summaries.

## Project Structure

```text
Student-ERP-system/
├── package.json
├── next.config.ts
├── netlify.toml
├── supabase_schema.sql
├── .env.example
└── src/
    ├── app/
    │   ├── layout.tsx
    │   ├── globals.css
    │   ├── page.tsx
    │   ├── login/
    │   ├── dashboard/
    │   ├── students/
    │   ├── teachers/
    │   ├── classes/
    │   ├── attendance/
    │   ├── fees/
    │   └── exams/
    ├── components/
    └── lib/
        ├── actions.ts
        ├── auth.ts
        ├── seed.ts
        ├── supabase.ts
        └── validation.ts
```

## Running Locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Ensure tables exist in Supabase by running `supabase_schema.sql` once in **Supabase Dashboard → SQL Editor**.

3. Create `.env` from `.env.example` (if not already present):

   ```ini
   SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   SUPABASE_KEY=sb_secret_YOUR_SECRET_KEY
   SCHOOL_ERP_SECRET=change-this-secret
   ```

4. Start the Next.js server:

   ```bash
   npm run dev
   ```

5. Open `http://localhost:3000` and log in with `admin` / `admin123`.

## Single-Server Deployment (Netlify / Vercel)

Because everything runs in a single **Next.js** server:

1. Push the repo to GitHub (confirm `.env` is ignored by `.gitignore`).
2. In **Netlify** (or **Vercel**), import the GitHub repository (`netlify.toml` is already configured with `command = "npm run build"` and `publish = ".next"`).
3. Add these Environment Variables in your Netlify/Vercel site settings:
   - `SUPABASE_URL`
   - `SUPABASE_KEY`
   - `SCHOOL_ERP_SECRET` (any long random string)
4. Deploy — your Next.js app and server actions connect directly to Supabase over HTTPS with no separate backend server needed.
