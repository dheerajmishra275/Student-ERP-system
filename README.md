# Student Management System – Mini School ERP (Supabase Backend)

A beginner-friendly web application built with **Python 3**, **Flask**, **Supabase**, and **Bootstrap 5** to manage school students, teachers, classes, daily attendance, fee payments, and examination results.

## Features

1. **Admin Login & Logout**: Session-based authentication with hashed passwords (`werkzeug.security`), CSRF protection, and route protection.
2. **Dashboard**: Live Supabase counts for Total Students, Total Teachers, Total Classes, and Present Today, plus recent registrations and quick navigation.
3. **Student Management**: Add, view, edit, delete, search (by name or admission number), and filter students by class.
4. **Teacher Management**: Add, view, edit, delete, and search teachers with unique Teacher ID validation.
5. **Class & Section Management**: Create, edit, and delete classes (preventing deletion when students are still assigned).
6. **Attendance Management**: Mark or update daily attendance by class and date without duplicate student-date entries, and view attendance logs.
7. **Fee Management**: Record and search fee payments with automatic `Due Amount = Total Fee - Paid Amount` calculation.
8. **Examination & Result Management**: Enter subject marks (`Obtained Marks <= Maximum Marks`) and view student percentage summaries.

## Project Structure

```text
Student-ERP-system/
├── app.py
├── requirements.txt
├── supabase_schema.sql
├── Procfile
├── render.yaml
├── netlify.toml
├── netlify-public/
├── .env.example
├── static/
│   ├── style.css
│   └── script.js
├── templates/
│   ├── base.html
│   ├── login.html
│   ├── dashboard.html
│   ├── students.html
│   ├── add_student.html
│   ├── teachers.html
│   ├── add_teacher.html
│   ├── classes.html
│   ├── attendance.html
│   ├── fees.html
│   └── exams.html
└── tests/
    └── test_app.py
```

## Setup & Running Locally

1. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

2. Create the tables in Supabase (one-time setup):
   - Open your project in the **Supabase Dashboard** → **SQL Editor**.
   - Copy the contents of `supabase_schema.sql` and click **Run**.

3. Configure `.env` (already configured if `.env` exists; otherwise copy `.env.example`):

   ```ini
   SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   SUPABASE_KEY=sb_secret_YOUR_SECRET_KEY
   SCHOOL_ERP_SECRET=change-this-secret
   ```

4. Start the Flask server (automatically seeds the `admin` user and sample school records on first run):

   ```bash
   python3 app.py
   ```

5. Open `http://127.0.0.1:5000` in your browser.

### Demo Login Credentials (Local Demonstration Only)

- **Username:** `admin`
- **Password:** `admin123`

## Deploying on Netlify (with Render Backend)

Because Netlify does not natively run long-lived Python/Flask servers, this project uses **Render** (`gunicorn`) to run `app.py` and **Netlify** (`netlify.toml`) as a reverse proxy so your app is served on your `.netlify.app` URL:

1. Push this repository to GitHub (make sure `.env` is **not** committed — it is listed in `.gitignore`).
2. **Deploy the Flask backend on Render:**
   - Sign in to [Render](https://render.com) → **New +** → **Blueprint** (or **Web Service**) and connect your GitHub repo (`render.yaml` and `Procfile` are already included).
   - Add the environment variables in Render:
     - `SUPABASE_URL`
     - `SUPABASE_KEY`
     - `SCHOOL_ERP_SECRET` (auto-generated if using `render.yaml`)
   - Copy your Render URL (for example, `https://school-erp-backend.onrender.com`).
3. **Update `netlify.toml` and deploy on Netlify:**
   - Replace `YOUR-RENDER-APP.onrender.com` in `netlify.toml` with your actual Render domain and push to GitHub.
   - Sign in to [Netlify](https://netlify.com) → **Add new site** → **Import an existing project** → select your GitHub repo.
   - Netlify reads `netlify.toml` (`publish = "netlify-public"`) and proxies all routes (`/*`) cleanly to your Flask app!

## Running Tests

```bash
python3 -m pytest -v
```
