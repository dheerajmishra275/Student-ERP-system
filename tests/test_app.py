"""Test suite for the Mini School ERP (Supabase REST backend)."""

from datetime import date
import re
import sqlite3

import pytest

import app as erp_app


class _MockSupabaseDB:
    """In-memory SQLite-backed mock implementing SupabaseDB methods for offline tests."""

    def __init__(self, conn):
        self.conn = conn

    def _parse_filters(self, filters):
        where_clauses = []
        params = []
        if not filters:
            return "", params

        items = list(filters.items()) if isinstance(filters, dict) else list(filters)
        for key, val in items:
            if key == "or":
                inner = val.strip()[1:-1]
                or_parts = []
                for expr in inner.split(","):
                    col, op_val = expr.split(".", 1)
                    if op_val.startswith("ilike."):
                        term = op_val[len("ilike."):].strip("*")
                        or_parts.append(f"{col} LIKE ?")
                        params.append(f"%{term}%")
                if or_parts:
                    where_clauses.append("(" + " OR ".join(or_parts) + ")")
            elif val.startswith("eq."):
                where_clauses.append(f"{key} = ?")
                params.append(val[3:])
            elif val.startswith("gt."):
                where_clauses.append(f"{key} > ?")
                params.append(float(val[3:]))

        if not where_clauses:
            return "", params
        return " WHERE " + " AND ".join(where_clauses), params

    def _attach_embeds(self, table, rows, select):
        if "classes(" in select and table == "students":
            cls_map = {
                r["id"]: dict(r)
                for r in self.conn.execute("SELECT * FROM classes").fetchall()
            }
            for row in rows:
                row["classes"] = cls_map.get(row["class_id"], {})
        if "students!inner(" in select and table in ("attendance", "fees", "exams"):
            cls_map = {
                r["id"]: dict(r)
                for r in self.conn.execute("SELECT * FROM classes").fetchall()
            }
            st_map = {
                r["id"]: dict(r)
                for r in self.conn.execute("SELECT * FROM students").fetchall()
            }
            for row in rows:
                st = dict(st_map.get(row["student_id"], {}))
                st["classes"] = cls_map.get(st.get("class_id"), {})
                row["students"] = st
        return rows

    def select(self, table, select="*", filters=None, order=None, limit=None):
        where_sql, params = self._parse_filters(filters)
        sql = f"SELECT * FROM {table}{where_sql}"
        if order:
            order_parts = []
            for part in order.split(","):
                col, direction = part.strip().split(".")
                order_parts.append(f"{col} {direction.upper()}")
            sql += " ORDER BY " + ", ".join(order_parts)
        if limit is not None:
            sql += f" LIMIT {int(limit)}"
        rows = [dict(r) for r in self.conn.execute(sql, params).fetchall()]
        return self._attach_embeds(table, rows, select)

    def count(self, table, filters=None):
        where_sql, params = self._parse_filters(filters)
        sql = f"SELECT COUNT(*) AS cnt FROM {table}{where_sql}"
        return self.conn.execute(sql, params).fetchone()["cnt"]

    def insert(self, table, payload):
        items = payload if isinstance(payload, list) else [payload]
        inserted = []
        try:
            for item in items:
                cols = ", ".join(item.keys())
                placeholders = ", ".join("?" for _ in item)
                cur = self.conn.execute(
                    f"INSERT INTO {table} ({cols}) VALUES ({placeholders})",
                    list(item.values()),
                )
                row = self.conn.execute(
                    f"SELECT * FROM {table} WHERE id = ?",
                    (cur.lastrowid,),
                ).fetchone()
                inserted.append(dict(row))
            self.conn.commit()
        except sqlite3.IntegrityError as exc:
            self.conn.rollback()
            raise erp_app.SupabaseUniqueError(str(exc), code="23505") from exc
        return inserted

    def upsert(self, table, payload, on_conflict):
        items = payload if isinstance(payload, list) else [payload]
        conflict_cols = [c.strip() for c in on_conflict.split(",")]
        results = []
        for item in items:
            cols = ", ".join(item.keys())
            placeholders = ", ".join("?" for _ in item)
            update_cols = [c for c in item.keys() if c not in conflict_cols]
            update_sql = ", ".join(f"{c} = excluded.{c}" for c in update_cols)
            self.conn.execute(
                f"INSERT INTO {table} ({cols}) VALUES ({placeholders}) "
                f"ON CONFLICT ({on_conflict}) DO UPDATE SET {update_sql}",
                list(item.values()),
            )
            results.append(dict(item))
        self.conn.commit()
        return results

    def update(self, table, filters, payload):
        where_sql, params = self._parse_filters(filters)
        set_sql = ", ".join(f"{k} = ?" for k in payload.keys())
        try:
            self.conn.execute(
                f"UPDATE {table} SET {set_sql}{where_sql}",
                list(payload.values()) + params,
            )
            self.conn.commit()
        except sqlite3.IntegrityError as exc:
            self.conn.rollback()
            raise erp_app.SupabaseUniqueError(str(exc), code="23505") from exc
        return self.select(table, filters=filters)

    def delete(self, table, filters):
        where_sql, params = self._parse_filters(filters)
        self.conn.execute(f"DELETE FROM {table}{where_sql}", params)
        self.conn.commit()
        return []

    def close(self):
        pass


@pytest.fixture
def client(monkeypatch):
    """Create an isolated in-memory schema and Flask test client."""
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(
        """
        CREATE TABLE admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL
        );
        CREATE TABLE classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            class_name TEXT NOT NULL,
            section TEXT NOT NULL,
            UNIQUE (class_name, section)
        );
        CREATE TABLE teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            teacher_id TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            gender TEXT NOT NULL,
            subject TEXT NOT NULL,
            phone TEXT NOT NULL,
            email TEXT NOT NULL,
            qualification TEXT NOT NULL
        );
        CREATE TABLE students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            admission_no TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            father_name TEXT NOT NULL,
            gender TEXT NOT NULL,
            dob TEXT NOT NULL,
            phone TEXT NOT NULL,
            address TEXT NOT NULL,
            class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
            section TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE attendance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            attendance_date TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('Present', 'Absent')),
            UNIQUE (student_id, attendance_date)
        );
        CREATE TABLE fees (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            total_fee REAL NOT NULL,
            paid_amount REAL NOT NULL,
            due_amount REAL NOT NULL,
            payment_date TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('Paid', 'Partial', 'Pending'))
        );
        CREATE TABLE exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            exam_name TEXT NOT NULL,
            subject TEXT NOT NULL,
            max_marks REAL NOT NULL,
            obtained_marks REAL NOT NULL
        );
        """
    )

    mock_db = _MockSupabaseDB(conn)
    erp_app.app.config["TESTING"] = True
    erp_app.app.config["DB_SEEDED"] = False
    monkeypatch.setattr(erp_app, "create_supabase_client", lambda: mock_db)
    erp_app.init_db(mock_db)

    with erp_app.app.test_client() as test_client:
        yield test_client

    conn.close()


def extract_csrf(response):
    """Extract the CSRF token value from an HTML form response."""
    match = re.search(
        rb'name="csrf_token"\s+value="([^"]+)"',
        response.data,
    )
    assert match, "Expected csrf_token hidden field in HTML response"
    return match.group(1).decode("utf-8")


def login_admin(client):
    """Log in as the default admin user and return the CSRF token."""
    login_page = client.get("/login")
    token = extract_csrf(login_page)
    resp = client.post(
        "/login",
        data={"csrf_token": token, "username": "admin", "password": "admin123"},
        follow_redirects=True,
    )
    assert resp.status_code == 200
    assert b"Dashboard" in resp.data
    return extract_csrf(resp)


def test_supabase_client_headers():
    """Verify sb_secret_ keys send apikey and /rest/v1 suffix is normalized."""
    secret_client = erp_app.SupabaseDB("https://demo.supabase.co/rest/v1/", "sb_secret_abc123")
    assert secret_client.base_url == "https://demo.supabase.co/rest/v1"
    assert secret_client.session.headers["apikey"] == "sb_secret_abc123"
    assert "Authorization" not in secret_client.session.headers
    secret_client.close()

    jwt_client = erp_app.SupabaseDB("https://demo.supabase.co", "eyJheader.payload.sig")
    assert jwt_client.session.headers["Authorization"] == "Bearer eyJheader.payload.sig"
    jwt_client.close()


def test_unauthenticated_routes_redirect_to_login(client):
    """Unauthenticated users cannot access any ERP module pages."""
    protected_paths = [
        "/dashboard",
        "/students",
        "/students/add",
        "/teachers",
        "/teachers/add",
        "/classes",
        "/attendance",
        "/fees",
        "/exams",
    ]
    for path in protected_paths:
        resp = client.get(path)
        assert resp.status_code == 302
        assert "/login" in resp.headers["Location"]


def test_login_validation_and_logout(client):
    """Test invalid credentials, valid login, and logout."""
    login_page = client.get("/login")
    token = extract_csrf(login_page)

    bad_resp = client.post(
        "/login",
        data={"csrf_token": token, "username": "admin", "password": "wrongpassword"},
    )
    assert bad_resp.status_code == 401
    assert b"Invalid username or password" in bad_resp.data

    token = login_admin(client)

    logout_resp = client.post(
        "/logout",
        data={"csrf_token": token},
        follow_redirects=True,
    )
    assert logout_resp.status_code == 200
    assert b"School ERP Admin Login" in logout_resp.data

    after_logout = client.get("/dashboard")
    assert after_logout.status_code == 302
    assert "/login" in after_logout.headers["Location"]


def test_dashboard_counts_reflect_database(client):
    """Dashboard summary cards reflect live database counts."""
    login_admin(client)
    resp = client.get("/dashboard")
    assert resp.status_code == 200
    assert b">8<" in resp.data
    assert b">5<" in resp.data
    assert b">7<" in resp.data


def test_student_crud_search_and_validation(client):
    """Test adding, validating, searching, editing, and deleting a student."""
    login_admin(client)

    add_page = client.get("/students/add")
    token = extract_csrf(add_page)

    dup_resp = client.post(
        "/students/add",
        data={
            "csrf_token": token,
            "admission_no": "ADM-2026-001",
            "name": "Duplicate Kid",
            "father_name": "Father Kid",
            "gender": "Male",
            "dob": "2014-05-01",
            "phone": "9876543210",
            "address": "10 Main St",
            "class_id": "1",
            "section": "A",
        },
    )
    assert dup_resp.status_code == 400
    assert b"Admission Number already exists" in dup_resp.data

    bad_phone = client.post(
        "/students/add",
        data={
            "csrf_token": token,
            "admission_no": "ADM-2026-999",
            "name": "Test Student",
            "father_name": "Test Father",
            "gender": "Female",
            "dob": "2014-05-01",
            "phone": "12",
            "address": "10 Main St",
            "class_id": "1",
            "section": "A",
        },
    )
    assert bad_phone.status_code == 400
    assert b"Phone Number must contain 7 to 15 valid digits" in bad_phone.data

    create_resp = client.post(
        "/students/add",
        data={
            "csrf_token": token,
            "admission_no": "ADM-2026-999",
            "name": "Zoya Khan",
            "father_name": "Imran Khan",
            "gender": "Female",
            "dob": "2014-05-01",
            "phone": "9876543210",
            "address": "10 Main St",
            "class_id": "1",
            "section": "A",
        },
        follow_redirects=True,
    )
    assert create_resp.status_code == 200
    assert b"Zoya Khan" in create_resp.data

    search_resp = client.get("/students?q=ADM-2026-999")
    assert b"Zoya Khan" in search_resp.data
    assert b"Aarav Mehta" not in search_resp.data

    db = erp_app.create_supabase_client()
    student_id = db.select(
        "students", select="id", filters={"admission_no": "eq.ADM-2026-999"}, limit=1
    )[0]["id"]

    edit_page = client.get(f"/students/edit/{student_id}")
    edit_token = extract_csrf(edit_page)
    edit_resp = client.post(
        f"/students/edit/{student_id}",
        data={
            "csrf_token": edit_token,
            "admission_no": "ADM-2026-999",
            "name": "Zoya Khan Updated",
            "father_name": "Imran Khan",
            "gender": "Female",
            "dob": "2014-05-01",
            "phone": "9876543211",
            "address": "20 New St",
            "class_id": "2",
            "section": "A",
        },
        follow_redirects=True,
    )
    assert b"Zoya Khan Updated" in edit_resp.data

    del_token = extract_csrf(edit_resp)
    del_resp = client.post(
        f"/students/delete/{student_id}",
        data={"csrf_token": del_token},
        follow_redirects=True,
    )
    assert del_resp.status_code == 200
    assert b"deleted successfully" in del_resp.data


def test_teacher_crud_and_unique_id(client):
    """Test teacher creation, unique ID enforcement, and search."""
    login_admin(client)
    token = extract_csrf(client.get("/teachers/add"))

    dup_resp = client.post(
        "/teachers/add",
        data={
            "csrf_token": token,
            "teacher_id": "TCH-101",
            "name": "Dup Teacher",
            "gender": "Male",
            "subject": "Physics",
            "phone": "9876501111",
            "email": "dup@school.edu",
            "qualification": "M.Sc.",
        },
    )
    assert dup_resp.status_code == 400
    assert b"Teacher ID already exists" in dup_resp.data

    ok_resp = client.post(
        "/teachers/add",
        data={
            "csrf_token": token,
            "teacher_id": "TCH-200",
            "name": "Sonal Desai",
            "gender": "Female",
            "subject": "Biology",
            "phone": "9876501999",
            "email": "sonal@school.edu",
            "qualification": "M.Sc. Biology, B.Ed.",
        },
        follow_redirects=True,
    )
    assert ok_resp.status_code == 200
    assert b"Sonal Desai" in ok_resp.data

    search_resp = client.get("/teachers?q=Sonal")
    assert b"Sonal Desai" in search_resp.data
    assert b"Rajesh Sharma" not in search_resp.data


def test_classes_and_dependent_student_delete_rule(client):
    """Classes with enrolled students cannot be deleted; empty classes can."""
    login_admin(client)
    classes_page = client.get("/classes")
    token = extract_csrf(classes_page)

    blocked_resp = client.post(
        "/classes/delete/1",
        data={"csrf_token": token},
        follow_redirects=True,
    )
    assert b"Cannot delete" in blocked_resp.data

    add_resp = client.post(
        "/classes",
        data={"csrf_token": token, "class_name": "Class 11", "section": "c"},
        follow_redirects=True,
    )
    assert b"Class 11" in add_resp.data

    db = erp_app.create_supabase_client()
    new_class_id = db.select(
        "classes",
        select="id",
        filters={"class_name": "eq.Class 11", "section": "eq.C"},
        limit=1,
    )[0]["id"]

    del_token = extract_csrf(add_resp)
    del_resp = client.post(
        f"/classes/delete/{new_class_id}",
        data={"csrf_token": del_token},
        follow_redirects=True,
    )
    assert b"Deleted Class 11" in del_resp.data


def test_attendance_no_duplicates_and_updates(client):
    """Attendance upserts without creating duplicate student-date rows."""
    login_admin(client)
    att_page = client.get("/attendance?class_id=1&attendance_date=2026-12-09")
    token = extract_csrf(att_page)

    resp1 = client.post(
        "/attendance",
        data={
            "csrf_token": token,
            "class_id": "1",
            "attendance_date": "2026-12-09",
            "status_1": "Present",
            "status_2": "Absent",
        },
        follow_redirects=True,
    )
    assert resp1.status_code == 200
    assert b"Attendance saved for 2 student(s)" in resp1.data

    token2 = extract_csrf(resp1)
    resp2 = client.post(
        "/attendance",
        data={
            "csrf_token": token2,
            "class_id": "1",
            "attendance_date": "2026-12-09",
            "status_1": "Present",
            "status_2": "Present",
        },
        follow_redirects=True,
    )
    assert resp2.status_code == 200

    db = erp_app.create_supabase_client()
    rows = db.select(
        "attendance",
        select="student_id,status",
        filters={"attendance_date": "eq.2026-12-09"},
    )
    status_map = {r["student_id"]: r["status"] for r in rows}
    assert status_map[1] == "Present"
    assert status_map[2] == "Present"


def test_fees_calculation_and_validation(client):
    """Fee due_amount is calculated automatically and paid > total is rejected."""
    login_admin(client)
    token = extract_csrf(client.get("/fees"))

    bad_fee = client.post(
        "/fees",
        data={
            "csrf_token": token,
            "student_id": "1",
            "total_fee": "5000",
            "paid_amount": "6000",
            "payment_date": date.today().isoformat(),
            "status": "Paid",
        },
    )
    assert bad_fee.status_code == 400
    assert b"Paid Amount cannot exceed Total Fee" in bad_fee.data

    ok_fee = client.post(
        "/fees",
        data={
            "csrf_token": token,
            "student_id": "4",
            "total_fee": "12000",
            "paid_amount": "4500",
            "payment_date": "2026-12-09",
            "status": "Partial",
        },
        follow_redirects=True,
    )
    assert ok_fee.status_code == 200
    assert b"7500.00" in ok_fee.data


def test_exams_validation_and_percentage_summary(client):
    """Exams reject obtained > max and compute student percentage correctly."""
    login_admin(client)
    token = extract_csrf(client.get("/exams"))

    bad_exam = client.post(
        "/exams",
        data={
            "csrf_token": token,
            "student_id": "2",
            "exam_name": "Final 2026",
            "subject": "Math",
            "max_marks": "100",
            "obtained_marks": "105",
        },
    )
    assert bad_exam.status_code == 400
    assert b"Obtained Marks cannot exceed Maximum Marks" in bad_exam.data

    client.post(
        "/exams",
        data={
            "csrf_token": token,
            "student_id": "2",
            "exam_name": "Final 2026",
            "subject": "Math",
            "max_marks": "100",
            "obtained_marks": "80",
        },
        follow_redirects=True,
    )
    ok_exam = client.post(
        "/exams",
        data={
            "csrf_token": token,
            "student_id": "2",
            "exam_name": "Final 2026",
            "subject": "Science",
            "max_marks": "100",
            "obtained_marks": "90",
        },
        follow_redirects=True,
    )
    assert ok_exam.status_code == 200
    assert b"85.00%" in ok_exam.data
