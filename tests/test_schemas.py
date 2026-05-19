import pytest
from pydantic import ValidationError

from schemas import UserCreate


def test_valid_user():
    u = UserCreate(name='A', mobile='1234567890', email='a@b.com', address='x')
    assert u.name == 'A'


def test_invalid_mobile():
    with pytest.raises(ValidationError):
        UserCreate(name='B', mobile='12345', email='b@b.com', address='x')


def test_invalid_email():
    with pytest.raises(ValidationError):
        UserCreate(name='C', mobile='1234567890', email='not-an-email', address='x')


def test_invalid_name_html():
    with pytest.raises(ValidationError):
        UserCreate(name='<h1>Sourabh</h1>', mobile='1234567890', email='test@example.com', address='x')
