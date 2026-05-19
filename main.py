from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from fastapi.requests import Request
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm

from sqlalchemy.orm import Session
from datetime import datetime, timedelta
import jwt
from passlib.context import CryptContext
import random
import smtplib
import os
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

import models
import schemas
import crud
from database import engine, SessionLocal

# --- Security Config ---
SECRET_KEY = "your-very-secret-key-do-not-share-in-prod"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# --- Email / SMTP Config ---
# Set these as environment variables OR replace the defaults below for local testing.
# For Gmail: enable 2-Step Verification → generate an App Password at
# https://myaccount.google.com/apppasswords  (select Mail + Windows Computer)
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "465"))
SMTP_USER = os.getenv("SMTP_USER", "rishikesh10.ugale@gmail.com")   # ← replace
SMTP_PASS = os.getenv("SMTP_PASS", "gahrozxojmpysjeg") # ← replac

# --- Initialize DB (create tables, migrate columns) ---
models.Base.metadata.create_all(bind=engine)

from sqlalchemy import text
with engine.connect() as conn:
    try:
        # Migrate: add email column if missing (legacy)
        res = conn.execute(text("PRAGMA table_info(users)")).fetchall()
        cols = [row[1] for row in res]
        if 'email' not in cols:
            conn.execute(text("ALTER TABLE users ADD COLUMN email VARCHAR"))
        if 'account_id' not in cols:
            conn.execute(text("ALTER TABLE users ADD COLUMN account_id INTEGER DEFAULT 0"))
        conn.commit()
    except Exception:
        pass

    try:
        # Migrate: add full_name column to accounts if missing
        res = conn.execute(text("PRAGMA table_info(accounts)")).fetchall()
        cols = [row[1] for row in res]
        if 'full_name' not in cols:
            conn.execute(text("ALTER TABLE accounts ADD COLUMN full_name VARCHAR DEFAULT 'User'"))
        conn.commit()
    except Exception:
        pass

app = FastAPI()

# --- Static & Templates ---
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

# --- Dependencies ---
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# --- Auth Helper Functions ---
def verify_password(plain_password, hashed_password):
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password):
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: timedelta = None):
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta if expires_delta else timedelta(minutes=15))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

# --- OTP Helper ---
def generate_otp() -> str:
    """Generate a zero-padded 4-digit OTP string (e.g. '0437')."""
    return f"{random.randint(0, 9999):04d}"

def send_otp_email(to_email: str, otp: str):
    """Send the OTP to the user via Gmail SMTP (TLS on port 587)."""
    subject = "Your Nexus Verification Code"
    html_body = f"""
    <div style="font-family:Inter,sans-serif;max-width:480px;margin:auto;
                background:#0f111a;color:#f8fafc;padding:2rem;border-radius:12px;
                border:1px solid rgba(99,102,241,0.3);">
        <h2 style="color:#6366f1;margin-bottom:0.5rem;">&#x1F510; Nexus Verification</h2>
        <p style="color:#94a3b8;margin-bottom:1.5rem;">Use the code below to verify your email address.
           It is valid for <strong>2 minutes</strong>.</p>
        <div style="font-size:2.5rem;font-weight:800;letter-spacing:0.4em;
                    text-align:center;padding:1.5rem;
                    background:rgba(99,102,241,0.15);border-radius:8px;
                    border:1px solid rgba(99,102,241,0.4);color:#a5b4fc;">
            {otp}
        </div>
        <p style="color:#64748b;font-size:0.85rem;margin-top:1.5rem;">
            If you did not request this code, please ignore this email.
        </p>
    </div>
    """

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = SMTP_USER
    msg["To"] = to_email
    msg.attach(MIMEText(html_body, "html"))

    if SMTP_PORT == 465:
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT) as server:
            server.login(SMTP_USER, SMTP_PASS)
            server.sendmail(SMTP_USER, to_email, msg.as_string())
    else:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.ehlo()
            server.starttls()
            server.login(SMTP_USER, SMTP_PASS)
            server.sendmail(SMTP_USER, to_email, msg.as_string())

async def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        identifier: str = payload.get("sub")
        if identifier is None:
            raise credentials_exception
    except jwt.PyJWTError:
        raise credentials_exception

    account = crud.get_account_by_identifier(db, identifier=identifier)
    if account is None:
        raise credentials_exception
    return account

async def parse_user_request(request: Request):
    content_type = request.headers.get('content-type', '')
    if 'application/json' in content_type:
        data = await request.json()
    else:
        form = await request.form()
        data = dict(form)
    return schemas.UserCreate(**data)

# --- Routes ---

# Home Page
@app.get("/", response_class=HTMLResponse)
def home(request: Request):
    template = templates.env.get_template("index.html")
    content = template.render({"request": request})
    return content

# Auth Routes
@app.post("/send-otp")
def send_otp(payload: schemas.OTPRequest, db: Session = Depends(get_db)):
    """Generate a 4-digit OTP, persist it, and email it to the user."""
    # Lazy cleanup: remove any OTP rows past their 5-minute DB retention window
    crud.cleanup_expired_otps(db)

    otp = generate_otp()
    crud.create_otp_record(db, email=payload.email, otp=otp)

    try:
        send_otp_email(to_email=payload.email, otp=otp)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to send OTP email. Check SMTP credentials. ({str(e)})"
        )

    return {"message": "OTP sent successfully. Please check your inbox."}


@app.post("/signup", response_model=schemas.Token)
def signup(account: schemas.AccountCreate, db: Session = Depends(get_db)):
    # ── Step 1: Verify OTP ──────────────────────────────────────────────────
    otp_record = crud.get_latest_otp(db, email=account.email)
    if not otp_record:
        raise HTTPException(status_code=400, detail="No OTP found. Please request an OTP first.")
    if datetime.utcnow() > otp_record.valid_until:
        raise HTTPException(status_code=400, detail="OTP has expired. Please request a new one.")
    if otp_record.otp != account.otp:
        raise HTTPException(status_code=400, detail="Incorrect OTP. Please try again.")

    # ── Step 2: Check identifier uniqueness ─────────────────────────────────
    db_account = crud.get_account_by_identifier(db, identifier=account.identifier)
    if db_account:
        raise HTTPException(status_code=400, detail="Identifier already registered")

    # ── Step 3: Create account & clean up OTP ───────────────────────────────
    hashed_password = get_password_hash(account.password)
    new_account = crud.create_account(db, account=account, hashed_password=hashed_password)
    crud.delete_otp_record(db, email=account.email)  # consume the OTP

    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": new_account.identifier}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.post("/login", response_model=schemas.Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    account = crud.get_account_by_identifier(db, identifier=form_data.username)
    if not account or not verify_password(form_data.password, account.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect identifier or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": account.identifier}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.get("/me")
def read_users_me(current_user: models.Account = Depends(get_current_user)):
    return {"identifier": current_user.identifier, "full_name": current_user.full_name}


# Protected CRUD Routes (all scoped to current_user.id)
@app.post("/users")
async def create_user(request: Request, db: Session = Depends(get_db), current_user: models.Account = Depends(get_current_user)):
    user = await parse_user_request(request)
    return crud.create_user(db, user, account_id=current_user.id)

@app.get("/users")
def get_users(db: Session = Depends(get_db), current_user: models.Account = Depends(get_current_user)):
    return crud.get_users(db, account_id=current_user.id)

@app.get("/users/{user_id}")
def get_user(user_id: int, db: Session = Depends(get_db), current_user: models.Account = Depends(get_current_user)):
    return crud.get_user_by_id(db, user_id=user_id, account_id=current_user.id)

@app.put("/users/{user_id}")
async def update_user(user_id: int, request: Request, db: Session = Depends(get_db), current_user: models.Account = Depends(get_current_user)):
    user = await parse_user_request(request)
    return crud.update_user(db, user_id, user, account_id=current_user.id)

@app.delete("/users/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db), current_user: models.Account = Depends(get_current_user)):
    return crud.delete_user(db, user_id, account_id=current_user.id)