from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

# 1. Update the URL for SQLite (creates a file named FastAPIDB.db)
DATABASE_URL = "sqlite:///./FastAPIDB.db"

# 2. Add 'connect_args' for SQLite thread compatibility
engine = create_engine(
    DATABASE_URL, connect_args={"check_same_thread": False}
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()
