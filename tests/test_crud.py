from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi.testclient import TestClient

from models import Base
import crud
from schemas import UserCreate


def test_crud_flow_in_memory():
    engine = create_engine('sqlite:///:memory:', connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)
    db = SessionLocal()

    # Create
    user_in = UserCreate(name='T', mobile='1234567890', email='t@e.com', address='a')
    created = crud.create_user(db, user_in)
    assert created.id is not None

    # Read
    users = crud.get_users(db)
    assert len(users) == 1

    # Update
    upd = UserCreate(name='T2', mobile='0987654321', email='t2@e.com', address='b')
    updated = crud.update_user(db, created.id, upd)
    assert updated.name == 'T2'

    # Delete
    deleted = crud.delete_user(db, created.id)
    assert deleted is not None
    assert crud.get_users(db) == []

    db.close()


def test_create_user_via_form():
    from main import app
    client = TestClient(app)

    response = client.post('/users', data={
        'name': 'Form Test',
        'mobile': '1234567890',
        'email': 'form@test.com',
        'address': 'Form Address'
    })

    assert response.status_code == 200
    assert response.json()['email'] == 'form@test.com'
