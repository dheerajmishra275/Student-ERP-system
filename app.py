"""Student Management System - Mini School ERP (Supabase Backend Edition).

A beginner-friendly Flask + Supabase web application for managing students,
teachers, classes, daily attendance, fee payments, and examination results.
"""

from collections import Counter, defaultdict
from datetime import date
from functools import wraps
import os
import re
import secrets

from dotenv import load_dotenv
from flask import (
    Flask,
    abort,
    flash,
    g,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
import requests
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash


load_dotenv()

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1)
app.config["SECRET_KEY"] = os.environ.get(
    "SCHOOL_ERP_SECRET", "dev-school-erp-secret-key-change-in-prod"
)
app.config["SUPABASE_URL"] = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
app.config["SUPABASE_KEY"] = (
    os.environ.get("SUPABASE_KEY")
    or os.environ.get("SUPABASE_SECRET_KEY")
    or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    or ""
)
app.config["DB_SEEDED"] = False


# ---------------------------------------------------------------------------
# Supabase REST API Client & Initialization
# ---------------------------------------------------------------------------

class SupabaseError(Exception):
    """Base exception for Supabase REST API errors."""

    def __init__(self, message, code=None, status_code=None):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


class SupabaseUniqueError(SupabaseError):
    """Raised when a unique constraint (PostgreSQL 23505) is violated."""


class SupabaseTableMissingError(SupabaseError):
    """Raised when required tables have not been created in Supabase yet."""


class SupabaseDB:
    """Minimal REST client for Supabase PostgREST (/rest/v1)."""

    def __init__(self, url, api_key):
        if not url or not api_key:
            raise SupabaseError(
                "Missing SUPABASE_URL or SUPABASE_KEY in environment / .env file."
            )
        cleaned_url = url.strip().rstrip("/")
        if cleaned_url.endswith("/rest/v1"):
            cleaned_url = cleaned_url[:-len("/rest/v1")]
        self.base_url = f"{cleaned_url}/rest/v1"
        self.session = requests.Session()
        headers = {
            "apikey": api_key,
            "Content-Type": "application/json",
        }
        # Legacy JWT service_role keys require Authorization header; sb_secret_ keys use apikey.
        if api_key.startswith("eyJ"):
            headers["Authorization"] = f"Bearer {api_key}"
        self.session.headers.update(headers)

    def _raise_for_error(self, resp):
        if resp.ok:
            return
        try:
            payload = resp.json()
        except ValueError:
            payload = {}

        code = payload.get("code")
        message = payload.get("message") or resp.text or f"HTTP {resp.status_code}"
        if resp.status_code == 409 or code == "23505":
            raise SupabaseUniqueError(message, code=code, status_code=resp.status_code)
        if resp.status_code == 404 or code in ("PGRST205", "42P01"):
            raise SupabaseTableMissingError(message, code=code, status_code=resp.status_code)
        raise SupabaseError(message, code=code, status_code=resp.status_code)

    def select(self, table, select="*", filters=None, order=None, limit=None):
        """Fetch rows from a Supabase table."""
        params = [("select", select)]
        if filters:
            if isinstance(filters, dict):
                for key, val in filters.items():
                    params.append((key, val))
            else:
                params.extend(filters)
        if order:
            params.append(("order", order))
        if limit is not None:
            params.append(("limit", str(limit)))

        resp = self.session.get(f"{self.base_url}/{table}", params=params, timeout=15)
        self._raise_for_error(resp)
        return resp.json()

    def count(self, table, filters=None):
        """Return exact row count matching optional filters."""
        params = [("select", "id")]
        if filters:
            if isinstance(filters, dict):
                for key, val in filters.items():
                    params.append((key, val))
            else:
                params.extend(filters)

        resp = self.session.head(
            f"{self.base_url}/{table}",
            params=params,
            headers={"Prefer": "count=exact"},
            timeout=15,
        )
        self._raise_for_error(resp)
        content_range = resp.headers.get("Content-Range", "*/0")
        return int(content_range.split("/")[-1])

    def insert(self, table, payload):
        """Insert one row or a list of rows and return inserted records."""
        resp = self.session.post(
            f"{self.base_url}/{table}",
            json=payload,
            headers={"Prefer": "return=representation"},
            timeout=15,
        )
        self._raise_for_error(resp)
        return resp.json()

    def upsert(self, table, payload, on_conflict):
        """Insert or update rows based on a unique conflict column list."""
        resp = self.session.post(
            f"{self.base_url}/{table}",
            params={"on_conflict": on_conflict},
            json=payload,
            headers={"Prefer": "resolution=merge-duplicates,return=representation"},
            timeout=15,
        )
        self._raise_for_error(resp)
        return resp.json()

    def update(self, table, filters, payload):
        """Update rows matching filters and return updated records."""
        params = list(filters.items()) if isinstance(filters, dict) else list(filters)
        resp = self.session.patch(
            f"{self.base_url}/{table}",
            params=params,
            json=payload,
            headers={"Prefer": "return=representation"},
            timeout=15,
        )
        self._raise_for_error(resp)
        return resp.json()

    def delete(self, table, filters):
        """Delete rows matching filters."""
        params = list(filters.items()) if isinstance(filters, dict) else list(filters)
        resp = self.session.delete(
            f"{self.base_url}/{table}",
            params=params,
            headers={"Prefer": "return=representation"},
            timeout=15,
        )
        self._raise_for_error(resp)
        return resp.json()

    def close(self):
        """Close underlying HTTP session."""
        self.session.close()


def create_supabase_client():
    """Instantiate a SupabaseDB client from Flask config."""
    return SupabaseDB(app.config["SUPABASE_URL"], app.config["SUPABASE_KEY"])


def get_db():
    """Return a per-request SupabaseDB client."""
    if "db" not in g:
        g.db = create_supabase_client()
    return g.db


@app.teardown_appcontext
def close_db(exception=None):
    """Close the per-request HTTP session."""
    db = g.pop("db", None)
    if db is not None:
        db.close()


def safe_ilike_term(raw_term):
    """Strip PostgREST logical grouping characters for safe *term* search."""
    cleaned = re.sub(r"[*,()]", " ", raw_term or "").strip()
    return f"*{cleaned}*"


def init_db(db=None):
    """Verify Supabase tables exist and seed demo admin + sample records once."""
    client = db or create_supabase_client()
    try:
        admins = client.select("admins", select="id", limit=1)
        if not admins:
            seed_sample_data(client)
        app.config["DB_SEEDED"] = True
        return True
    except SupabaseTableMissingError:
        app.config["DB_SEEDED"] = False
        return False
    finally:
        if db is None:
            client.close()


def seed_sample_data(db):
    """Insert default demo admin and sample school records for demonstration."""
    password_hash = generate_password_hash("admin123", method="pbkdf2:sha256")
    db.insert("admins", {"username": "admin", "password_hash": password_hash})

    sample_classes = [
        {"class_name": "Class 6", "section": "A"},
        {"class_name": "Class 7", "section": "A"},
        {"class_name": "Class 8", "section": "A"},
        {"class_name": "Class 9", "section": "B"},
        {"class_name": "Class 10", "section": "A"},
    ]
    inserted_classes = db.insert("classes", sample_classes)
    class_map = {
        f"{row['class_name']}-{row['section']}": row["id"] for row in inserted_classes
    }

    sample_teachers = [
        {
            "teacher_id": "TCH-101",
            "name": "Rajesh Sharma",
            "gender": "Male",
            "subject": "Mathematics",
            "phone": "9876501001",
            "email": "rajesh.sharma@school.edu",
            "qualification": "M.Sc. Mathematics, B.Ed.",
        },
        {
            "teacher_id": "TCH-102",
            "name": "Priya Nair",
            "gender": "Female",
            "subject": "Science",
            "phone": "9876501002",
            "email": "priya.nair@school.edu",
            "qualification": "M.Sc. Physics, B.Ed.",
        },
        {
            "teacher_id": "TCH-103",
            "name": "Ananya Verma",
            "gender": "Female",
            "subject": "English",
            "phone": "9876501003",
            "email": "ananya.verma@school.edu",
            "qualification": "M.A. English, B.Ed.",
        },
        {
            "teacher_id": "TCH-104",
            "name": "Vikram Patel",
            "gender": "Male",
            "subject": "Computer Science",
            "phone": "9876501004",
            "email": "vikram.patel@school.edu",
            "qualification": "MCA, B.Ed.",
        },
        {
            "teacher_id": "TCH-105",
            "name": "Meena Kulkarni",
            "gender": "Female",
            "subject": "Social Studies",
            "phone": "9876501005",
            "email": "meena.kulkarni@school.edu",
            "qualification": "M.A. History, B.Ed.",
        },
    ]
    db.insert("teachers", sample_teachers)

    sample_students = [
        {
            "admission_no": "ADM-2026-001",
            "name": "Aarav Mehta",
            "father_name": "Suresh Mehta",
            "gender": "Male",
            "dob": "2014-04-12",
            "phone": "9811122331",
            "address": "12 Green Park, Delhi",
            "class_id": class_map["Class 6-A"],
            "section": "A",
        },
        {
            "admission_no": "ADM-2026-002",
            "name": "Diya Singh",
            "father_name": "Rakesh Singh",
            "gender": "Female",
            "dob": "2014-08-23",
            "phone": "9811122332",
            "address": "45 Model Town, Jaipur",
            "class_id": class_map["Class 6-A"],
            "section": "A",
        },
        {
            "admission_no": "ADM-2026-003",
            "name": "Kabir Joshi",
            "father_name": "Mahesh Joshi",
            "gender": "Male",
            "dob": "2013-02-19",
            "phone": "9811122333",
            "address": "78 Civil Lines, Pune",
            "class_id": class_map["Class 7-A"],
            "section": "A",
        },
        {
            "admission_no": "ADM-2026-004",
            "name": "Ishita Rao",
            "father_name": "Prakash Rao",
            "gender": "Female",
            "dob": "2012-11-05",
            "phone": "9811122334",
            "address": "22 Indiranagar, Bengaluru",
            "class_id": class_map["Class 8-A"],
            "section": "A",
        },
        {
            "admission_no": "ADM-2026-005",
            "name": "Rohan Das",
            "father_name": "Subhash Das",
            "gender": "Male",
            "dob": "2011-06-30",
            "phone": "9811122335",
            "address": "9 Salt Lake, Kolkata",
            "class_id": class_map["Class 9-B"],
            "section": "B",
        },
        {
            "admission_no": "ADM-2026-006",
            "name": "Sneha Iyer",
            "father_name": "Venkat Iyer",
            "gender": "Female",
            "dob": "2011-09-14",
            "phone": "9811122336",
            "address": "14 Adyar, Chennai",
            "class_id": class_map["Class 9-B"],
            "section": "B",
        },
        {
            "admission_no": "ADM-2026-007",
            "name": "Arjun Kapoor",
            "father_name": "Deepak Kapoor",
            "gender": "Male",
            "dob": "2010-01-25",
            "phone": "9811122337",
            "address": "31 Sector 17, Chandigarh",
            "class_id": class_map["Class 10-A"],
            "section": "A",
        },
        {
            "admission_no": "ADM-2026-008",
            "name": "Neha Gupta",
            "father_name": "Anil Gupta",
            "gender": "Female",
            "dob": "2010-07-18",
            "phone": "9811122338",
            "address": "56 Gomti Nagar, Lucknow",
            "class_id": class_map["Class 10-A"],
            "section": "A",
        },
    ]
    inserted_students = db.insert("students", sample_students)
    student_ids = [row["id"] for row in inserted_students]
    today_str = date.today().isoformat()

    attendance_records = [
        {
            "student_id": sid,
            "attendance_date": today_str,
            "status": "Absent" if idx == 4 else "Present",
        }
        for idx, sid in enumerate(student_ids)
    ]
    db.insert("attendance", attendance_records)

    sample_fees = [
        {
            "student_id": student_ids[0],
            "total_fee": 15000.0,
            "paid_amount": 15000.0,
            "due_amount": 0.0,
            "payment_date": today_str,
            "status": "Paid",
        },
        {
            "student_id": student_ids[1],
            "total_fee": 15000.0,
            "paid_amount": 10000.0,
            "due_amount": 5000.0,
            "payment_date": today_str,
            "status": "Partial",
        },
        {
            "student_id": student_ids[2],
            "total_fee": 16000.0,
            "paid_amount": 16000.0,
            "due_amount": 0.0,
            "payment_date": today_str,
            "status": "Paid",
        },
        {
            "student_id": student_ids[3],
            "total_fee": 18000.0,
            "paid_amount": 0.0,
            "due_amount": 18000.0,
            "payment_date": today_str,
            "status": "Pending",
        },
        {
            "student_id": student_ids[6],
            "total_fee": 20000.0,
            "paid_amount": 12000.0,
            "due_amount": 8000.0,
            "payment_date": today_str,
            "status": "Partial",
        },
    ]
    db.insert("fees", sample_fees)

    sample_exams = [
        {
            "student_id": student_ids[0],
            "exam_name": "Mid-Term 2026",
            "subject": "Mathematics",
            "max_marks": 100,
            "obtained_marks": 85,
        },
        {
            "student_id": student_ids[0],
            "exam_name": "Mid-Term 2026",
            "subject": "English",
            "max_marks": 100,
            "obtained_marks": 78,
        },
        {
            "student_id": student_ids[0],
            "exam_name": "Mid-Term 2026",
            "subject": "Science",
            "max_marks": 100,
            "obtained_marks": 90,
        },
        {
            "student_id": student_ids[6],
            "exam_name": "Mid-Term 2026",
            "subject": "Mathematics",
            "max_marks": 100,
            "obtained_marks": 92,
        },
        {
            "student_id": student_ids[6],
            "exam_name": "Mid-Term 2026",
            "subject": "English",
            "max_marks": 100,
            "obtained_marks": 84,
        },
        {
            "student_id": student_ids[6],
            "exam_name": "Mid-Term 2026",
            "subject": "Science",
            "max_marks": 100,
            "obtained_marks": 88,
        },
        {
            "student_id": student_ids[7],
            "exam_name": "Mid-Term 2026",
            "subject": "Mathematics",
            "max_marks": 100,
            "obtained_marks": 76,
        },
        {
            "student_id": student_ids[7],
            "exam_name": "Mid-Term 2026",
            "subject": "Science",
            "max_marks": 100,
            "obtained_marks": 82,
        },
    ]
    db.insert("exams", sample_exams)


@app.cli.command("init-db")
def init_db_command():
    """Seed sample data once Supabase tables are created."""
    if init_db():
        print("Supabase tables verified and seeded.")
    else:
        print("Supabase tables missing. Run supabase_schema.sql in Supabase SQL Editor first.")


# ---------------------------------------------------------------------------
# Security & Auth Helpers
# ---------------------------------------------------------------------------

def get_csrf_token():
    """Return or create a per-session CSRF token."""
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_hex(24)
    return session["csrf_token"]


@app.context_processor
def inject_template_globals():
    """Expose CSRF token and current date to all templates."""
    return {
        "csrf_token": get_csrf_token,
        "today_date": date.today().isoformat(),
    }


@app.before_request
def validate_csrf_on_post():
    """Validate CSRF token on every POST request."""
    if request.method == "POST":
        expected = session.get("csrf_token")
        provided = request.form.get("csrf_token")
        if not expected or not provided or not secrets.compare_digest(expected, provided):
            abort(400, description="Invalid or missing CSRF token.")


def login_required(view_func):
    """Redirect unauthenticated visitors to the login page."""
    @wraps(view_func)
    def wrapped_view(*args, **kwargs):
        if "admin_id" not in session:
            flash("Please log in as Admin to access that page.", "warning")
            return redirect(url_for("login"))
        if not app.config.get("DB_SEEDED") and not init_db(get_db()):
            session.pop("admin_id", None)
            session.pop("admin_username", None)
            return redirect(url_for("login"))
        return view_func(*args, **kwargs)
    return wrapped_view


@app.errorhandler(SupabaseTableMissingError)
def handle_missing_tables(_err):
    """Show a setup prompt if Supabase tables have not been created yet."""
    session.pop("admin_id", None)
    session.pop("admin_username", None)
    flash(
        "Supabase tables are not created yet. Run supabase_schema.sql in "
        "Supabase SQL Editor and refresh.",
        "warning",
    )
    return render_template("login.html", username=""), 503


# ---------------------------------------------------------------------------
# Validation Helpers
# ---------------------------------------------------------------------------

def is_valid_phone(phone_text):
    """Check that phone number contains between 7 and 15 digits."""
    digits = re.sub(r"\D", "", phone_text or "")
    return 7 <= len(digits) <= 15 and bool(re.fullmatch(r"[0-9+\-\s()]+", phone_text.strip()))


def is_valid_email(email_text):
    """Basic email format validation."""
    return bool(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", (email_text or "").strip()))


def parse_non_negative_float(raw_value):
    """Parse float safely or return None if invalid."""
    try:
        val = float(raw_value)
        if val != val:
            return None
        return val
    except (TypeError, ValueError):
        return None


def validate_student_form(form, db):
    """Validate student form fields and return (cleaned_data, errors)."""
    cleaned = {
        "admission_no": (form.get("admission_no") or "").strip(),
        "name": (form.get("name") or "").strip(),
        "father_name": (form.get("father_name") or "").strip(),
        "gender": (form.get("gender") or "").strip(),
        "dob": (form.get("dob") or "").strip(),
        "phone": (form.get("phone") or "").strip(),
        "address": (form.get("address") or "").strip(),
        "class_id": (form.get("class_id") or "").strip(),
        "section": (form.get("section") or "").strip(),
    }
    errors = []

    if not cleaned["admission_no"]:
        errors.append("Admission Number is required.")
    if not cleaned["name"]:
        errors.append("Student Name is required.")
    if not cleaned["father_name"]:
        errors.append("Father's Name is required.")
    if cleaned["gender"] not in ("Male", "Female", "Other"):
        errors.append("Please select a valid gender.")
    if not cleaned["dob"]:
        errors.append("Date of Birth is required.")
    if not cleaned["phone"] or not is_valid_phone(cleaned["phone"]):
        errors.append("Phone Number must contain 7 to 15 valid digits.")
    if not cleaned["address"]:
        errors.append("Address is required.")

    if not cleaned["class_id"] or not cleaned["class_id"].isdigit():
        errors.append("Please assign the student to a valid class.")
    else:
        rows = db.select(
            "classes",
            select="id,class_name,section",
            filters={"id": f"eq.{int(cleaned['class_id'])}"},
            limit=1,
        )
        if not rows:
            errors.append("Selected class does not exist.")
        elif not cleaned["section"]:
            cleaned["section"] = rows[0]["section"]

    if not cleaned["section"]:
        errors.append("Section is required.")

    return cleaned, errors


def validate_teacher_form(form):
    """Validate teacher form fields and return (cleaned_data, errors)."""
    cleaned = {
        "teacher_id": (form.get("teacher_id") or "").strip(),
        "name": (form.get("name") or "").strip(),
        "gender": (form.get("gender") or "").strip(),
        "subject": (form.get("subject") or "").strip(),
        "phone": (form.get("phone") or "").strip(),
        "email": (form.get("email") or "").strip(),
        "qualification": (form.get("qualification") or "").strip(),
    }
    errors = []

    if not cleaned["teacher_id"]:
        errors.append("Teacher ID is required.")
    if not cleaned["name"]:
        errors.append("Teacher Name is required.")
    if cleaned["gender"] not in ("Male", "Female", "Other"):
        errors.append("Please select a valid gender.")
    if not cleaned["subject"]:
        errors.append("Subject is required.")
    if not cleaned["phone"] or not is_valid_phone(cleaned["phone"]):
        errors.append("Phone Number must contain 7 to 15 valid digits.")
    if not cleaned["email"] or not is_valid_email(cleaned["email"]):
        errors.append("Please enter a valid Email Address.")
    if not cleaned["qualification"]:
        errors.append("Qualification is required.")

    return cleaned, errors


# ---------------------------------------------------------------------------
# Module 1: Admin Login & Logout
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    """Redirect root URL to Dashboard if authenticated, otherwise Login."""
    if "admin_id" in session:
        return redirect(url_for("dashboard"))
    return redirect(url_for("login"))


@app.route("/login", methods=["GET", "POST"])
def login():
    """Authenticate the school admin using hashed password verification."""
    if "admin_id" in session:
        return redirect(url_for("dashboard"))

    db = get_db()
    if not app.config.get("DB_SEEDED"):
        if not init_db(db):
            flash(
                "Supabase tables are not created yet. Run supabase_schema.sql in "
                "Supabase SQL Editor and refresh.",
                "warning",
            )
            return render_template("login.html", username=""), 503

    if request.method == "POST":
        username = (request.form.get("username") or "").strip()
        password = request.form.get("password") or ""

        if not username or not password:
            flash("Please enter both username and password.", "danger")
            return render_template("login.html", username=username), 400

        admins = db.select(
            "admins",
            select="id,username,password_hash",
            filters={"username": f"eq.{username}"},
            limit=1,
        )
        admin = admins[0] if admins else None

        if admin and check_password_hash(admin["password_hash"], password):
            session["admin_id"] = admin["id"]
            session["admin_username"] = admin["username"]
            flash(f"Welcome back, {admin['username']}!", "success")
            return redirect(url_for("dashboard"))

        flash("Invalid username or password. Please try again.", "danger")
        return render_template("login.html", username=username), 401

    return render_template("login.html", username="")


@app.route("/logout", methods=["GET", "POST"])
def logout():
    """End the current admin session and redirect to the login page."""
    session.pop("admin_id", None)
    session.pop("admin_username", None)
    flash("You have been logged out successfully.", "info")
    return redirect(url_for("login"))


# ---------------------------------------------------------------------------
# Module 2: Dashboard
# ---------------------------------------------------------------------------

@app.route("/dashboard")
@login_required
def dashboard():
    """Display live Supabase counts, quick links, and recent registrations."""
    db = get_db()
    today_str = date.today().isoformat()

    total_students = db.count("students")
    total_teachers = db.count("teachers")
    total_classes = db.count("classes")
    present_today = db.count(
        "attendance",
        {"attendance_date": f"eq.{today_str}", "status": "eq.Present"},
    )
    absent_today = db.count(
        "attendance",
        {"attendance_date": f"eq.{today_str}", "status": "eq.Absent"},
    )
    pending_fees_count = db.count("fees", {"due_amount": "gt.0"})

    recent_raw = db.select(
        "students",
        select="id,admission_no,name,phone,section,classes(class_name)",
        order="id.desc",
        limit=5,
    )
    recent_students = []
    for row in recent_raw:
        cls = row.get("classes") or {}
        recent_students.append(
            {
                "id": row["id"],
                "admission_no": row["admission_no"],
                "name": row["name"],
                "phone": row["phone"],
                "section": row["section"],
                "class_name": cls.get("class_name", ""),
            }
        )

    return render_template(
        "dashboard.html",
        total_students=total_students,
        total_teachers=total_teachers,
        total_classes=total_classes,
        present_today=present_today,
        absent_today=absent_today,
        pending_fees_count=pending_fees_count,
        recent_students=recent_students,
    )


# ---------------------------------------------------------------------------
# Module 3: Student Management
# ---------------------------------------------------------------------------

@app.route("/students")
@login_required
def students():
    """List students with search by name/admission_no and filter by class."""
    db = get_db()
    search_query = (request.args.get("q") or "").strip()
    class_filter = (request.args.get("class_id") or "").strip()

    filters = []
    if search_query:
        pattern = safe_ilike_term(search_query)
        filters.append(("or", f"(name.ilike.{pattern},admission_no.ilike.{pattern})"))
    if class_filter and class_filter.isdigit():
        filters.append(("class_id", f"eq.{int(class_filter)}"))

    raw_students = db.select(
        "students",
        select="*,classes(class_name,section)",
        filters=filters,
        order="id.desc",
    )
    student_list = []
    for row in raw_students:
        cls = row.get("classes") or {}
        item = dict(row)
        item["class_name"] = cls.get("class_name", "")
        item["class_section"] = cls.get("section", "")
        student_list.append(item)

    classes_list = db.select(
        "classes",
        select="id,class_name,section",
        order="class_name.asc,section.asc",
    )

    return render_template(
        "students.html",
        students=student_list,
        classes=classes_list,
        search_query=search_query,
        class_filter=class_filter,
    )


@app.route("/students/add", methods=["GET", "POST"])
@login_required
def add_student():
    """Create a new student record with validation."""
    db = get_db()
    classes_list = db.select(
        "classes",
        select="id,class_name,section",
        order="class_name.asc,section.asc",
    )

    if request.method == "POST":
        cleaned, errors = validate_student_form(request.form, db)
        if errors:
            for err in errors:
                flash(err, "danger")
            return render_template(
                "add_student.html",
                mode="add",
                student=cleaned,
                classes=classes_list,
            ), 400

        try:
            db.insert(
                "students",
                {
                    "admission_no": cleaned["admission_no"],
                    "name": cleaned["name"],
                    "father_name": cleaned["father_name"],
                    "gender": cleaned["gender"],
                    "dob": cleaned["dob"],
                    "phone": cleaned["phone"],
                    "address": cleaned["address"],
                    "class_id": int(cleaned["class_id"]),
                    "section": cleaned["section"],
                },
            )
            flash(f"Student '{cleaned['name']}' added successfully.", "success")
            return redirect(url_for("students"))
        except SupabaseUniqueError:
            flash("Admission Number already exists. Please use a unique number.", "danger")
            return render_template(
                "add_student.html",
                mode="add",
                student=cleaned,
                classes=classes_list,
            ), 400

    return render_template(
        "add_student.html",
        mode="add",
        student={},
        classes=classes_list,
    )


@app.route("/students/edit/<int:student_id>", methods=["GET", "POST"])
@login_required
def edit_student(student_id):
    """Update an existing student's record."""
    db = get_db()
    rows = db.select("students", filters={"id": f"eq.{student_id}"}, limit=1)
    if not rows:
        flash("Student record not found.", "warning")
        return redirect(url_for("students"))
    existing = rows[0]

    classes_list = db.select(
        "classes",
        select="id,class_name,section",
        order="class_name.asc,section.asc",
    )

    if request.method == "POST":
        cleaned, errors = validate_student_form(request.form, db)
        if errors:
            for err in errors:
                flash(err, "danger")
            cleaned["id"] = student_id
            return render_template(
                "add_student.html",
                mode="edit",
                student=cleaned,
                classes=classes_list,
            ), 400

        try:
            db.update(
                "students",
                {"id": f"eq.{student_id}"},
                {
                    "admission_no": cleaned["admission_no"],
                    "name": cleaned["name"],
                    "father_name": cleaned["father_name"],
                    "gender": cleaned["gender"],
                    "dob": cleaned["dob"],
                    "phone": cleaned["phone"],
                    "address": cleaned["address"],
                    "class_id": int(cleaned["class_id"]),
                    "section": cleaned["section"],
                },
            )
            flash(f"Student '{cleaned['name']}' updated successfully.", "success")
            return redirect(url_for("students"))
        except SupabaseUniqueError:
            flash("Admission Number already belongs to another student.", "danger")
            cleaned["id"] = student_id
            return render_template(
                "add_student.html",
                mode="edit",
                student=cleaned,
                classes=classes_list,
            ), 400

    return render_template(
        "add_student.html",
        mode="edit",
        student=dict(existing),
        classes=classes_list,
    )


@app.route("/students/delete/<int:student_id>", methods=["POST"])
@login_required
def delete_student(student_id):
    """Delete a student record and cascading attendance/fees/exam entries."""
    db = get_db()
    rows = db.select("students", select="id,name", filters={"id": f"eq.{student_id}"}, limit=1)
    if not rows:
        flash("Student record not found.", "warning")
        return redirect(url_for("students"))

    db.delete("students", {"id": f"eq.{student_id}"})
    flash(f"Student '{rows[0]['name']}' deleted successfully.", "info")
    return redirect(url_for("students"))


# ---------------------------------------------------------------------------
# Module 4: Teacher Management
# ---------------------------------------------------------------------------

@app.route("/teachers")
@login_required
def teachers():
    """List teachers with search by name, teacher ID, or subject."""
    db = get_db()
    search_query = (request.args.get("q") or "").strip()

    filters = []
    if search_query:
        pattern = safe_ilike_term(search_query)
        filters.append(
            ("or", f"(name.ilike.{pattern},teacher_id.ilike.{pattern},subject.ilike.{pattern})")
        )

    teacher_list = db.select("teachers", filters=filters, order="id.desc")
    return render_template(
        "teachers.html",
        teachers=teacher_list,
        search_query=search_query,
    )


@app.route("/teachers/add", methods=["GET", "POST"])
@login_required
def add_teacher():
    """Add a new teacher with unique Teacher ID validation."""
    db = get_db()

    if request.method == "POST":
        cleaned, errors = validate_teacher_form(request.form)
        if errors:
            for err in errors:
                flash(err, "danger")
            return render_template("add_teacher.html", mode="add", teacher=cleaned), 400

        try:
            db.insert("teachers", cleaned)
            flash(f"Teacher '{cleaned['name']}' added successfully.", "success")
            return redirect(url_for("teachers"))
        except SupabaseUniqueError:
            flash("Teacher ID already exists. Please use a unique ID.", "danger")
            return render_template("add_teacher.html", mode="add", teacher=cleaned), 400

    return render_template("add_teacher.html", mode="add", teacher={})


@app.route("/teachers/edit/<int:record_id>", methods=["GET", "POST"])
@login_required
def edit_teacher(record_id):
    """Update an existing teacher's details."""
    db = get_db()
    rows = db.select("teachers", filters={"id": f"eq.{record_id}"}, limit=1)
    if not rows:
        flash("Teacher record not found.", "warning")
        return redirect(url_for("teachers"))
    existing = rows[0]

    if request.method == "POST":
        cleaned, errors = validate_teacher_form(request.form)
        if errors:
            for err in errors:
                flash(err, "danger")
            cleaned["id"] = record_id
            return render_template("add_teacher.html", mode="edit", teacher=cleaned), 400

        try:
            db.update("teachers", {"id": f"eq.{record_id}"}, cleaned)
            flash(f"Teacher '{cleaned['name']}' updated successfully.", "success")
            return redirect(url_for("teachers"))
        except SupabaseUniqueError:
            flash("Teacher ID already belongs to another teacher.", "danger")
            cleaned["id"] = record_id
            return render_template("add_teacher.html", mode="edit", teacher=cleaned), 400

    return render_template("add_teacher.html", mode="edit", teacher=dict(existing))


@app.route("/teachers/delete/<int:record_id>", methods=["POST"])
@login_required
def delete_teacher(record_id):
    """Delete a teacher record."""
    db = get_db()
    rows = db.select("teachers", select="id,name", filters={"id": f"eq.{record_id}"}, limit=1)
    if not rows:
        flash("Teacher record not found.", "warning")
        return redirect(url_for("teachers"))

    db.delete("teachers", {"id": f"eq.{record_id}"})
    flash(f"Teacher '{rows[0]['name']}' deleted successfully.", "info")
    return redirect(url_for("teachers"))


# ---------------------------------------------------------------------------
# Module 5: Class and Section Management
# ---------------------------------------------------------------------------

def load_classes_with_counts(db):
    """Return all classes ordered nicely along with enrolled student counts."""
    class_rows = db.select(
        "classes",
        select="id,class_name,section",
        order="class_name.asc,section.asc",
    )
    student_rows = db.select("students", select="class_id")
    counts = Counter(row["class_id"] for row in student_rows)

    result = []
    for cls in class_rows:
        item = dict(cls)
        item["student_count"] = counts.get(cls["id"], 0)
        result.append(item)
    return result


@app.route("/classes", methods=["GET", "POST"])
@login_required
def classes():
    """List classes and handle creating a new class and section."""
    db = get_db()

    if request.method == "POST":
        class_name = (request.form.get("class_name") or "").strip()
        section = (request.form.get("section") or "").strip().upper()

        if not class_name or not section:
            flash("Both Class Name and Section are required.", "danger")
            return render_template(
                "classes.html",
                classes=load_classes_with_counts(db),
                edit_class=None,
                form_data={"class_name": class_name, "section": section},
            ), 400

        try:
            db.insert("classes", {"class_name": class_name, "section": section})
            flash(f"{class_name} (Section {section}) added successfully.", "success")
            return redirect(url_for("classes"))
        except SupabaseUniqueError:
            flash(f"{class_name} (Section {section}) already exists.", "danger")
            return render_template(
                "classes.html",
                classes=load_classes_with_counts(db),
                edit_class=None,
                form_data={"class_name": class_name, "section": section},
            ), 400

    return render_template(
        "classes.html",
        classes=load_classes_with_counts(db),
        edit_class=None,
        form_data={},
    )


@app.route("/classes/edit/<int:class_id>", methods=["GET", "POST"])
@login_required
def edit_class(class_id):
    """Edit an existing class and section."""
    db = get_db()
    rows = db.select("classes", filters={"id": f"eq.{class_id}"}, limit=1)
    if not rows:
        flash("Class not found.", "warning")
        return redirect(url_for("classes"))
    target = rows[0]

    if request.method == "POST":
        class_name = (request.form.get("class_name") or "").strip()
        section = (request.form.get("section") or "").strip().upper()

        if not class_name or not section:
            flash("Both Class Name and Section are required.", "danger")
            return render_template(
                "classes.html",
                classes=load_classes_with_counts(db),
                edit_class=target,
                form_data={"class_name": class_name, "section": section},
            ), 400

        try:
            db.update(
                "classes",
                {"id": f"eq.{class_id}"},
                {"class_name": class_name, "section": section},
            )
            flash(f"Updated to {class_name} (Section {section}).", "success")
            return redirect(url_for("classes"))
        except SupabaseUniqueError:
            flash(f"{class_name} (Section {section}) already exists.", "danger")
            return render_template(
                "classes.html",
                classes=load_classes_with_counts(db),
                edit_class=target,
                form_data={"class_name": class_name, "section": section},
            ), 400

    return render_template(
        "classes.html",
        classes=load_classes_with_counts(db),
        edit_class=target,
        form_data={"class_name": target["class_name"], "section": target["section"]},
    )


@app.route("/classes/delete/<int:class_id>", methods=["POST"])
@login_required
def delete_class(class_id):
    """Delete a class only when no students are assigned to it."""
    db = get_db()
    rows = db.select("classes", filters={"id": f"eq.{class_id}"}, limit=1)
    if not rows:
        flash("Class not found.", "warning")
        return redirect(url_for("classes"))
    target = rows[0]

    dependent_count = db.count("students", {"class_id": f"eq.{class_id}"})
    if dependent_count > 0:
        flash(
            f"Cannot delete {target['class_name']} - {target['section']} because "
            f"{dependent_count} student(s) are assigned to it.",
            "danger",
        )
        return redirect(url_for("classes"))

    db.delete("classes", {"id": f"eq.{class_id}"})
    flash(f"Deleted {target['class_name']} (Section {target['section']}).", "info")
    return redirect(url_for("classes"))


# ---------------------------------------------------------------------------
# Module 6: Attendance Management
# ---------------------------------------------------------------------------

@app.route("/attendance", methods=["GET", "POST"])
@login_required
def attendance():
    """Mark/update class attendance by date and view saved attendance logs."""
    db = get_db()
    classes_list = db.select(
        "classes",
        select="id,class_name,section",
        order="class_name.asc,section.asc",
    )

    if request.method == "POST":
        class_id = (request.form.get("class_id") or "").strip()
        attendance_date = (request.form.get("attendance_date") or "").strip()

        if not class_id or not class_id.isdigit() or not attendance_date:
            flash("Please select both a class and a date.", "danger")
            return redirect(url_for("attendance"))

        students_in_class = db.select(
            "students",
            select="id",
            filters={"class_id": f"eq.{int(class_id)}"},
        )
        if not students_in_class:
            flash("No students found in the selected class.", "warning")
            return redirect(
                url_for("attendance", class_id=class_id, attendance_date=attendance_date)
            )

        upsert_rows = []
        for student in students_in_class:
            status = request.form.get(f"status_{student['id']}")
            if status in ("Present", "Absent"):
                upsert_rows.append(
                    {
                        "student_id": student["id"],
                        "attendance_date": attendance_date,
                        "status": status,
                    }
                )

        if upsert_rows:
            db.upsert("attendance", upsert_rows, on_conflict="student_id,attendance_date")

        flash(
            f"Attendance saved for {len(upsert_rows)} student(s) on {attendance_date}.",
            "success",
        )
        return redirect(
            url_for(
                "attendance",
                class_id=class_id,
                attendance_date=attendance_date,
                view_class_id=class_id,
                view_date=attendance_date,
            )
        )

    selected_date = (request.args.get("attendance_date") or date.today().isoformat()).strip()
    selected_class_id = (request.args.get("class_id") or "").strip()
    if not selected_class_id and classes_list:
        selected_class_id = str(classes_list[0]["id"])

    mark_students = []
    has_existing_records = False
    if selected_class_id and selected_class_id.isdigit():
        class_students = db.select(
            "students",
            select="id,admission_no,name,section",
            filters={"class_id": f"eq.{int(selected_class_id)}"},
            order="admission_no.asc,name.asc",
        )
        existing_rows = db.select(
            "attendance",
            select="student_id,status",
            filters={"attendance_date": f"eq.{selected_date}"},
        )
        status_by_student = {row["student_id"]: row["status"] for row in existing_rows}

        for st in class_students:
            existing_status = status_by_student.get(st["id"])
            if existing_status is not None:
                has_existing_records = True
            mark_students.append(
                {
                    "id": st["id"],
                    "admission_no": st["admission_no"],
                    "name": st["name"],
                    "section": st["section"],
                    "existing_status": existing_status,
                }
            )

    view_date = (request.args.get("view_date") or selected_date).strip()
    view_class_id = (request.args.get("view_class_id") or "").strip()

    log_filters = []
    if view_date:
        log_filters.append(("attendance_date", f"eq.{view_date}"))

    raw_logs = db.select(
        "attendance",
        select=(
            "id,attendance_date,status,"
            "students!inner(admission_no,name,class_id,classes(class_name,section))"
        ),
        filters=log_filters,
        order="attendance_date.desc,id.desc",
    )

    attendance_logs = []
    for row in raw_logs:
        st = row.get("students") or {}
        cls = st.get("classes") or {}
        if view_class_id and view_class_id.isdigit() and str(st.get("class_id")) != view_class_id:
            continue
        attendance_logs.append(
            {
                "id": row["id"],
                "attendance_date": row["attendance_date"],
                "status": row["status"],
                "admission_no": st.get("admission_no", ""),
                "name": st.get("name", ""),
                "class_name": cls.get("class_name", ""),
                "section": cls.get("section", ""),
            }
        )
    attendance_logs.sort(key=lambda r: (r["attendance_date"], r["class_name"], r["name"]))

    present_count = sum(1 for row in attendance_logs if row["status"] == "Present")
    absent_count = sum(1 for row in attendance_logs if row["status"] == "Absent")

    return render_template(
        "attendance.html",
        classes=classes_list,
        selected_class_id=selected_class_id,
        selected_date=selected_date,
        mark_students=mark_students,
        has_existing_records=has_existing_records,
        view_date=view_date,
        view_class_id=view_class_id,
        attendance_logs=attendance_logs,
        present_count=present_count,
        absent_count=absent_count,
    )


# ---------------------------------------------------------------------------
# Module 7: Fee Management
# ---------------------------------------------------------------------------

def load_fee_context(db, search_query="", status_filter=""):
    """Fetch fee records, summary totals, and student dropdown list."""
    raw_fees = db.select(
        "fees",
        select="*,students!inner(admission_no,name,section,classes(class_name))",
        order="payment_date.desc,id.desc",
    )

    all_fees = []
    for row in raw_fees:
        st = row.get("students") or {}
        cls = st.get("classes") or {}
        item = dict(row)
        item["admission_no"] = st.get("admission_no", "")
        item["student_name"] = st.get("name", "")
        item["section"] = st.get("section", "")
        item["class_name"] = cls.get("class_name", "")
        all_fees.append(item)

    totals = {
        "total_billed": sum(float(r["total_fee"]) for r in all_fees),
        "total_collected": sum(float(r["paid_amount"]) for r in all_fees),
        "total_due": sum(float(r["due_amount"]) for r in all_fees),
    }

    records = []
    q_lower = search_query.lower()
    for item in all_fees:
        if (
            q_lower
            and q_lower not in item["student_name"].lower()
            and q_lower not in item["admission_no"].lower()
        ):
            continue
        if status_filter in ("Paid", "Partial", "Pending") and item["status"] != status_filter:
            continue
        records.append(item)

    raw_students = db.select(
        "students",
        select="id,admission_no,name,section,classes(class_name)",
        order="name.asc",
    )
    students_list = [
        {
            "id": st["id"],
            "admission_no": st["admission_no"],
            "name": st["name"],
            "section": st["section"],
            "class_name": (st.get("classes") or {}).get("class_name", ""),
        }
        for st in raw_students
    ]

    return records, students_list, totals


def validate_fee_form(form, db):
    """Validate fee payment inputs and compute due_amount."""
    student_id = (form.get("student_id") or "").strip()
    total_fee = parse_non_negative_float(form.get("total_fee"))
    paid_amount = parse_non_negative_float(form.get("paid_amount"))
    payment_date = (form.get("payment_date") or "").strip()
    status = (form.get("status") or "").strip()

    errors = []
    if not student_id or not student_id.isdigit():
        errors.append("Please select a valid student.")
    else:
        rows = db.select("students", select="id", filters={"id": f"eq.{int(student_id)}"}, limit=1)
        if not rows:
            errors.append("Selected student does not exist.")

    if total_fee is None or total_fee <= 0:
        errors.append("Total Fee must be greater than 0.")
    if paid_amount is None or paid_amount < 0:
        errors.append("Paid Amount cannot be negative.")
    if total_fee is not None and paid_amount is not None and paid_amount > total_fee:
        errors.append("Paid Amount cannot exceed Total Fee.")
    if not payment_date:
        errors.append("Payment Date is required.")
    if status not in ("Paid", "Partial", "Pending"):
        errors.append("Please select a valid payment status.")

    due_amount = 0.0
    if total_fee is not None and paid_amount is not None:
        due_amount = round(total_fee - paid_amount, 2)

    cleaned = {
        "student_id": student_id,
        "total_fee": form.get("total_fee") or "",
        "paid_amount": form.get("paid_amount") or "",
        "due_amount": due_amount,
        "payment_date": payment_date,
        "status": status,
    }
    return cleaned, total_fee, paid_amount, due_amount, errors


@app.route("/fees", methods=["GET", "POST"])
@login_required
def fees():
    """Record fee payments and list/search existing payment records."""
    db = get_db()
    search_query = (request.args.get("q") or "").strip()
    status_filter = (request.args.get("status") or "").strip()

    if request.method == "POST":
        cleaned, total_fee, paid_amount, due_amount, errors = validate_fee_form(request.form, db)
        if errors:
            for err in errors:
                flash(err, "danger")
            records, students_list, totals = load_fee_context(db, search_query, status_filter)
            return render_template(
                "fees.html",
                fees=records,
                students=students_list,
                totals=totals,
                edit_fee=None,
                form_data=cleaned,
                search_query=search_query,
                status_filter=status_filter,
            ), 400

        db.insert(
            "fees",
            {
                "student_id": int(cleaned["student_id"]),
                "total_fee": round(total_fee, 2),
                "paid_amount": round(paid_amount, 2),
                "due_amount": due_amount,
                "payment_date": cleaned["payment_date"],
                "status": cleaned["status"],
            },
        )
        flash("Fee payment record saved successfully.", "success")
        return redirect(url_for("fees"))

    records, students_list, totals = load_fee_context(db, search_query, status_filter)
    return render_template(
        "fees.html",
        fees=records,
        students=students_list,
        totals=totals,
        edit_fee=None,
        form_data={"payment_date": date.today().isoformat(), "status": "Paid"},
        search_query=search_query,
        status_filter=status_filter,
    )


@app.route("/fees/edit/<int:fee_id>", methods=["GET", "POST"])
@login_required
def edit_fee(fee_id):
    """Update an existing fee payment record."""
    db = get_db()
    rows = db.select("fees", filters={"id": f"eq.{fee_id}"}, limit=1)
    if not rows:
        flash("Fee record not found.", "warning")
        return redirect(url_for("fees"))
    existing = rows[0]

    if request.method == "POST":
        cleaned, total_fee, paid_amount, due_amount, errors = validate_fee_form(request.form, db)
        if errors:
            for err in errors:
                flash(err, "danger")
            records, students_list, totals = load_fee_context(db)
            return render_template(
                "fees.html",
                fees=records,
                students=students_list,
                totals=totals,
                edit_fee=existing,
                form_data=cleaned,
                search_query="",
                status_filter="",
            ), 400

        db.update(
            "fees",
            {"id": f"eq.{fee_id}"},
            {
                "student_id": int(cleaned["student_id"]),
                "total_fee": round(total_fee, 2),
                "paid_amount": round(paid_amount, 2),
                "due_amount": due_amount,
                "payment_date": cleaned["payment_date"],
                "status": cleaned["status"],
            },
        )
        flash("Fee record updated successfully.", "success")
        return redirect(url_for("fees"))

    records, students_list, totals = load_fee_context(db)
    return render_template(
        "fees.html",
        fees=records,
        students=students_list,
        totals=totals,
        edit_fee=existing,
        form_data=dict(existing),
        search_query="",
        status_filter="",
    )


@app.route("/fees/delete/<int:fee_id>", methods=["POST"])
@login_required
def delete_fee(fee_id):
    """Delete a fee payment record."""
    db = get_db()
    rows = db.select("fees", select="id", filters={"id": f"eq.{fee_id}"}, limit=1)
    if not rows:
        flash("Fee record not found.", "warning")
        return redirect(url_for("fees"))

    db.delete("fees", {"id": f"eq.{fee_id}"})
    flash("Fee record deleted successfully.", "info")
    return redirect(url_for("fees"))


# ---------------------------------------------------------------------------
# Module 8: Examination and Result Management
# ---------------------------------------------------------------------------

def load_exam_context(db, search_query="", exam_filter=""):
    """Fetch individual exam marks, grouped student result percentages, and students."""
    raw_exams = db.select(
        "exams",
        select="*,students!inner(admission_no,name,section,classes(class_name))",
        order="exam_name.asc,subject.asc",
    )

    all_exams = []
    for row in raw_exams:
        st = row.get("students") or {}
        cls = st.get("classes") or {}
        item = dict(row)
        item["admission_no"] = st.get("admission_no", "")
        item["student_name"] = st.get("name", "")
        item["section"] = st.get("section", "")
        item["class_name"] = cls.get("class_name", "")
        all_exams.append(item)

    exam_names = sorted({item["exam_name"] for item in all_exams})

    q_lower = search_query.lower()
    exam_records = []
    for item in all_exams:
        if q_lower and (
            q_lower not in item["student_name"].lower()
            and q_lower not in item["admission_no"].lower()
            and q_lower not in item["subject"].lower()
        ):
            continue
        if exam_filter and item["exam_name"] != exam_filter:
            continue
        exam_records.append(item)

    exam_records.sort(key=lambda r: (r["exam_name"], r["student_name"], r["subject"]))

    grouped = defaultdict(list)
    for item in exam_records:
        grouped[(item["student_id"], item["exam_name"])].append(item)

    result_summaries = []
    for (student_id, exam_name), entries in grouped.items():
        first = entries[0]
        total_obtained = sum(float(e["obtained_marks"]) for e in entries)
        total_max = sum(float(e["max_marks"]) for e in entries)
        percentage = round((total_obtained * 100.0) / total_max, 2) if total_max > 0 else 0.0
        result_summaries.append(
            {
                "student_id": student_id,
                "admission_no": first["admission_no"],
                "student_name": first["student_name"],
                "class_name": first["class_name"],
                "section": first["section"],
                "exam_name": exam_name,
                "subject_count": len(entries),
                "total_obtained": total_obtained,
                "total_max": total_max,
                "percentage": percentage,
            }
        )
    result_summaries.sort(key=lambda r: (r["exam_name"], -r["percentage"], r["student_name"]))

    raw_students = db.select(
        "students",
        select="id,admission_no,name,section,classes(class_name)",
        order="name.asc",
    )
    students_list = [
        {
            "id": st["id"],
            "admission_no": st["admission_no"],
            "name": st["name"],
            "section": st["section"],
            "class_name": (st.get("classes") or {}).get("class_name", ""),
        }
        for st in raw_students
    ]

    return exam_records, result_summaries, exam_names, students_list


def validate_exam_form(form, db):
    """Validate examination marks ensuring obtained marks <= maximum marks."""
    student_id = (form.get("student_id") or "").strip()
    exam_name = (form.get("exam_name") or "").strip()
    subject = (form.get("subject") or "").strip()
    max_marks = parse_non_negative_float(form.get("max_marks"))
    obtained_marks = parse_non_negative_float(form.get("obtained_marks"))

    errors = []
    if not student_id or not student_id.isdigit():
        errors.append("Please select a valid student.")
    else:
        rows = db.select("students", select="id", filters={"id": f"eq.{int(student_id)}"}, limit=1)
        if not rows:
            errors.append("Selected student does not exist.")

    if not exam_name:
        errors.append("Examination Name is required.")
    if not subject:
        errors.append("Subject is required.")
    if max_marks is None or max_marks <= 0:
        errors.append("Maximum Marks must be greater than 0.")
    if obtained_marks is None or obtained_marks < 0:
        errors.append("Obtained Marks cannot be negative.")
    if max_marks is not None and obtained_marks is not None and obtained_marks > max_marks:
        errors.append("Obtained Marks cannot exceed Maximum Marks.")

    cleaned = {
        "student_id": student_id,
        "exam_name": exam_name,
        "subject": subject,
        "max_marks": form.get("max_marks") or "",
        "obtained_marks": form.get("obtained_marks") or "",
    }
    return cleaned, max_marks, obtained_marks, errors


@app.route("/exams", methods=["GET", "POST"])
@login_required
def exams():
    """Save examination marks and display detailed & percentage results."""
    db = get_db()
    search_query = (request.args.get("q") or "").strip()
    exam_filter = (request.args.get("exam_name") or "").strip()

    if request.method == "POST":
        cleaned, max_marks, obtained_marks, errors = validate_exam_form(request.form, db)
        if errors:
            for err in errors:
                flash(err, "danger")
            records, summaries, exam_names, students_list = load_exam_context(
                db, search_query, exam_filter
            )
            return render_template(
                "exams.html",
                exams=records,
                summaries=summaries,
                exam_names=exam_names,
                students=students_list,
                edit_exam=None,
                form_data=cleaned,
                search_query=search_query,
                exam_filter=exam_filter,
            ), 400

        db.insert(
            "exams",
            {
                "student_id": int(cleaned["student_id"]),
                "exam_name": cleaned["exam_name"],
                "subject": cleaned["subject"],
                "max_marks": round(max_marks, 2),
                "obtained_marks": round(obtained_marks, 2),
            },
        )
        flash("Examination marks saved successfully.", "success")
        return redirect(url_for("exams"))

    records, summaries, exam_names, students_list = load_exam_context(
        db, search_query, exam_filter
    )
    return render_template(
        "exams.html",
        exams=records,
        summaries=summaries,
        exam_names=exam_names,
        students=students_list,
        edit_exam=None,
        form_data={"max_marks": "100"},
        search_query=search_query,
        exam_filter=exam_filter,
    )


@app.route("/exams/edit/<int:exam_id>", methods=["GET", "POST"])
@login_required
def edit_exam(exam_id):
    """Edit an existing examination marks entry."""
    db = get_db()
    rows = db.select("exams", filters={"id": f"eq.{exam_id}"}, limit=1)
    if not rows:
        flash("Examination record not found.", "warning")
        return redirect(url_for("exams"))
    existing = rows[0]

    if request.method == "POST":
        cleaned, max_marks, obtained_marks, errors = validate_exam_form(request.form, db)
        if errors:
            for err in errors:
                flash(err, "danger")
            records, summaries, exam_names, students_list = load_exam_context(db)
            return render_template(
                "exams.html",
                exams=records,
                summaries=summaries,
                exam_names=exam_names,
                students=students_list,
                edit_exam=existing,
                form_data=cleaned,
                search_query="",
                exam_filter="",
            ), 400

        db.update(
            "exams",
            {"id": f"eq.{exam_id}"},
            {
                "student_id": int(cleaned["student_id"]),
                "exam_name": cleaned["exam_name"],
                "subject": cleaned["subject"],
                "max_marks": round(max_marks, 2),
                "obtained_marks": round(obtained_marks, 2),
            },
        )
        flash("Examination marks updated successfully.", "success")
        return redirect(url_for("exams"))

    records, summaries, exam_names, students_list = load_exam_context(db)
    return render_template(
        "exams.html",
        exams=records,
        summaries=summaries,
        exam_names=exam_names,
        students=students_list,
        edit_exam=existing,
        form_data=dict(existing),
        search_query="",
        exam_filter="",
    )


@app.route("/exams/delete/<int:exam_id>", methods=["POST"])
@login_required
def delete_exam(exam_id):
    """Delete an examination marks record."""
    db = get_db()
    rows = db.select("exams", select="id", filters={"id": f"eq.{exam_id}"}, limit=1)
    if not rows:
        flash("Examination record not found.", "warning")
        return redirect(url_for("exams"))

    db.delete("exams", {"id": f"eq.{exam_id}"})
    flash("Examination record deleted successfully.", "info")
    return redirect(url_for("exams"))


if __name__ == "__main__":
    if not init_db():
        print(
            "\n[Setup Required] Supabase tables not found yet.\n"
            "Open Supabase Dashboard -> SQL Editor, paste supabase_schema.sql, and click Run.\n"
            "Then refresh http://127.0.0.1:5000 to auto-seed admin & sample data.\n"
        )
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", 5000)),
        debug=os.environ.get("FLASK_DEBUG", "true").lower() == "true",
    )
