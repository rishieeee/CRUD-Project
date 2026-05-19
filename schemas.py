from pydantic import BaseModel, field_validator
import re


class UserCreate(BaseModel):
    name: str
    mobile: str
    email: str
    address: str

    @field_validator('mobile')
    def mobile_must_be_10_digits(cls, v):
        digits = ''.join(filter(str.isdigit, v))
        if len(digits) != 10:
            raise ValueError('mobile must contain exactly 10 digits')
        return v

    @field_validator('email')
    def email_must_be_valid(cls, v):
        email_re = r"^[^\s@]+@[^\s@]+\.[^\s@]+$"
        if not re.match(email_re, v):
            raise ValueError('invalid email address')
        return v

    @field_validator('name', 'address')
    def no_html_tags(cls, v):
        if re.search(r'<[^>]+>', v):
            raise ValueError('HTML tags are not allowed')
        return v


class OTPRequest(BaseModel):
    email: str

    @field_validator('email')
    def email_must_be_valid(cls, v):
        email_re = r"^[^\s@]+@[^\s@]+\.[^\s@]+$"
        if not re.match(email_re, v):
            raise ValueError('invalid email address')
        return v


class AccountCreate(BaseModel):
    full_name: str
    identifier: str
    password: str
    email: str       # email that received the OTP
    otp: str         # 4-digit OTP entered by the user


class Token(BaseModel):
    access_token: str
    token_type: str