from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from models import User, Account, OTPStore
from schemas import UserCreate, AccountCreate


def cleanup_expired_otps(db: Session):
    db.query(OTPStore).filter(OTPStore.delete_at < datetime.utcnow()).delete()
    db.commit()


def create_otp_record(db: Session, email: str, otp: str):
    valid_until = datetime.utcnow() + timedelta(minutes=2)
    delete_at = datetime.utcnow() + timedelta(minutes=5)
    db_otp = OTPStore(email=email, otp=otp, created_at=datetime.utcnow(),
                      valid_until=valid_until, delete_at=delete_at)
    db.add(db_otp)
    db.commit()
    db.refresh(db_otp)
    return db_otp


def get_latest_otp(db: Session, email: str):
    return db.query(OTPStore).filter(OTPStore.email == email).order_by(OTPStore.id.desc()).first()


def delete_otp_record(db: Session, email: str):
    db.query(OTPStore).filter(OTPStore.email == email).delete()
    db.commit()


def get_account_by_identifier(db: Session, identifier: str):
    return db.query(Account).filter(Account.identifier == identifier).first()


def create_account(db: Session, account: AccountCreate, hashed_password: str):
    db_account = Account(
        full_name=account.full_name,
        identifier=account.identifier,
        hashed_password=hashed_password
    )
    db.add(db_account)
    db.commit()
    db.refresh(db_account)
    return db_account


def create_user(db: Session, user: UserCreate, account_id: int):
    db_user = User(**user.model_dump(), account_id=account_id)
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user


def get_users(db: Session, account_id: int):
    return db.query(User).filter(User.account_id == account_id).all()


def get_user_by_id(db: Session, user_id: int, account_id: int):
    return db.query(User).filter(User.id == user_id, User.account_id == account_id).first()


def update_user(db: Session, user_id: int, user: UserCreate, account_id: int):
    db_user = get_user_by_id(db, user_id, account_id)
    if db_user:
        for key, value in user.model_dump().items():
            setattr(db_user, key, value)
        db.commit()
        db.refresh(db_user)
    return db_user


def delete_user(db: Session, user_id: int, account_id: int):
    db_user = get_user_by_id(db, user_id, account_id)
    if db_user:
        db.delete(db_user)
        db.commit()
    return db_user
