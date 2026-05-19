const form = document.getElementById('userForm');
const userTable = document.getElementById('userTable');
const submitBtn = document.getElementById('submitBtn');
const cancelBtn = document.getElementById('cancelBtn');
const formTitle = document.getElementById('formTitle');
const userCount = document.getElementById('userCount');
const emptyState = document.getElementById('emptyState');
const toastContainer = document.getElementById('toast-container');

// Auth Elements
const authOverlay = document.getElementById('authOverlay');
const appDashboard = document.getElementById('appDashboard');
const loginForm = document.getElementById('loginForm');
const signupForm = document.getElementById('signupForm');
const tabLogin = document.getElementById('tabLogin');
const tabSignup = document.getElementById('tabSignup');

let editId = null;

// --- Auth Token Management ---
function getToken() {
    return localStorage.getItem('nexus_auth_token');
}

function setToken(token) {
    localStorage.setItem('nexus_auth_token', token);
}

function removeToken() {
    localStorage.removeItem('nexus_auth_token');
}

// Intercept all API calls to inject token, and handle 401s
async function apiFetch(url, options = {}) {
    const token = getToken();
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers
    };
    
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(url, { ...options, headers });
    
    if (response.status === 401) {
        showAuth();
        throw new Error('Unauthorized');
    }
    
    return response;
}

// --- Auth UI Toggles ---
function showAuth() {
    authOverlay.style.display = 'flex';
    appDashboard.style.display = 'none';
}

function showDashboard() {
    authOverlay.style.display = 'none';
    appDashboard.style.display = 'block';
    loadUsers(); // load data when dashboard is shown
}

function switchAuthTab(tab) {
    if (tab === 'login') {
        loginForm.style.display = 'block';
        signupForm.style.display = 'none';
        tabLogin.classList.add('active');
        tabSignup.classList.remove('active');
    } else {
        loginForm.style.display = 'none';
        signupForm.style.display = 'block';
        tabLogin.classList.remove('active');
        tabSignup.classList.add('active');
    }
}

// --- Auth Logic ---

function setUserGreeting(fullName, identifier) {
    const greetingEl = document.getElementById('userGreeting');
    const subtitleEl = document.getElementById('dashboardSubtitle');
    if (greetingEl) {
        greetingEl.textContent = `Hi, ${fullName || identifier || 'User'}!`;
    }
    if (subtitleEl) {
        subtitleEl.textContent = `${fullName ? fullName + "'s" : 'Your'} Contact Directory`;
    }
}

async function checkAuth() {
    const token = getToken();
    if (!token) {
        showAuth();
        return;
    }

    try {
        const res = await apiFetch('/me');
        const me = await res.json();
        setUserGreeting(me.full_name, me.identifier);
        showDashboard();
    } catch (e) {
        removeToken();
        showAuth();
    }
}

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const identifier = document.getElementById('loginIdentifier').value.trim();
    const password = document.getElementById('loginPassword').value;

    const formData = new URLSearchParams();
    formData.append('username', identifier);
    formData.append('password', password);

    try {
        const res = await fetch('/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: formData
        });

        if (!res.ok) throw new Error('Invalid credentials. Please check your email/phone and password.');

        const data = await res.json();
        setToken(data.access_token);
        loginForm.reset();

        // Fetch profile to get name
        const meRes = await apiFetch('/me');
        const me = await meRes.json();
        setUserGreeting(me.full_name, me.identifier);

        showToast(`Welcome back, ${me.full_name || me.identifier}!`, 'success');
        showDashboard();
    } catch (error) {
        showToast(error.message, 'error');
    }
});

// ── OTP helpers ─────────────────────────────────────────────────────────────

let otpCountdownInterval = null;
let otpExpired = false;

function startOtpCountdown(durationSeconds) {
    clearInterval(otpCountdownInterval);
    otpExpired = false;
    let remaining = durationSeconds;
    const timerEl = document.getElementById('otpTimerDisplay');
    const timerText = document.getElementById('otpTimerText');

    function tick() {
        const mins = Math.floor(remaining / 60);
        const secs = remaining % 60;
        timerText.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;

        if (remaining <= 30) {
            timerEl.classList.add('warning');
            timerEl.classList.remove('expired');
        }
        if (remaining <= 0) {
            clearInterval(otpCountdownInterval);
            otpExpired = true;
            timerText.textContent = 'Expired';
            timerEl.classList.remove('warning');
            timerEl.classList.add('expired');
            const sendBtn = document.getElementById('sendOtpBtn');
            if (sendBtn) {
                sendBtn.disabled = false;
                sendBtn.classList.remove('loading');
                sendBtn.innerHTML = '<i class="ph ph-arrow-counter-clockwise"></i>';
                sendBtn.title = 'Resend OTP';
            }
        }
        remaining--;
    }
    tick();
    otpCountdownInterval = setInterval(tick, 1000);
}

function setupOtpBoxNavigation() {
    const boxes = document.querySelectorAll('.otp-box');
    boxes.forEach((box, idx) => {
        box.addEventListener('input', (e) => {
            box.value = box.value.replace(/[^0-9]/g, '').slice(-1);
            box.classList.toggle('filled', box.value.length > 0);
            if (box.value && idx < boxes.length - 1) {
                boxes[idx + 1].focus();
            }
        });
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !box.value && idx > 0) {
                boxes[idx - 1].focus();
                boxes[idx - 1].value = '';
                boxes[idx - 1].classList.remove('filled');
            }
        });
        box.addEventListener('paste', (e) => {
            e.preventDefault();
            const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '');
            [...pasted.slice(0, 4)].forEach((ch, i) => {
                if (boxes[i]) { boxes[i].value = ch; boxes[i].classList.add('filled'); }
            });
            const lastFilled = Math.min(pasted.length, 4) - 1;
            if (boxes[lastFilled]) boxes[lastFilled].focus();
        });
    });
}

async function sendOtp() {
    const email = document.getElementById('signupEmail').value.trim();
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRe.test(email)) {
        showToast('Please enter a valid email address first.', 'error');
        return;
    }

    const sendBtn = document.getElementById('sendOtpBtn');
    sendBtn.disabled = true;
    sendBtn.classList.add('loading');
    sendBtn.innerHTML = '<i class="ph ph-spinner"></i>';

    try {
        const res = await fetch('/send-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to send OTP.');
        }

        const otpRow = document.getElementById('otpRow');
        otpRow.style.display = 'block';
        setupOtpBoxNavigation();
        startOtpCountdown(120);

        document.querySelectorAll('.otp-box').forEach(b => { b.value = ''; b.classList.remove('filled'); });
        document.getElementById('otp0').focus();

        sendBtn.classList.remove('loading');
        sendBtn.innerHTML = '<i class="ph ph-check"></i>';
        sendBtn.title = 'OTP sent!';

        showToast('OTP sent! Check your email inbox.', 'success');
    } catch (error) {
        sendBtn.disabled = false;
        sendBtn.classList.remove('loading');
        sendBtn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i>';
        showToast(error.message, 'error');
    }
}

document.getElementById('sendOtpBtn').addEventListener('click', sendOtp);

// ── Signup submit ────────────────────────────────────────────────────────────
signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName   = document.getElementById('signupFullName').value.trim();
    const identifier = document.getElementById('signupIdentifier').value.trim();
    const password   = document.getElementById('signupPassword').value;
    const email      = document.getElementById('signupEmail').value.trim();

    const otp = ['otp0','otp1','otp2','otp3']
        .map(id => document.getElementById(id).value)
        .join('');

    if (!fullName) { showToast('Please enter your full name.', 'error'); return; }
    if (otp.length !== 4) { showToast('Please enter the 4-digit OTP sent to your email.', 'error'); return; }
    if (otpExpired)       { showToast('OTP has expired. Please request a new one.', 'error'); return; }

    try {
        const res = await fetch('/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ full_name: fullName, identifier, password, email, otp })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Signup failed');
        }

        const data = await res.json();
        setToken(data.access_token);
        clearInterval(otpCountdownInterval);
        signupForm.reset();
        document.querySelectorAll('.otp-box').forEach(b => { b.value = ''; b.classList.remove('filled'); });
        document.getElementById('otpRow').style.display = 'none';
        setUserGreeting(fullName, identifier);
        showToast(`Welcome, ${fullName}! Your account is ready.`, 'success');
        showDashboard();
    } catch (error) {
        showToast(error.message, 'error');
    }
});


function logout() {
    removeToken();
    showAuth();
    showToast('You have been logged out.', 'info');
}

// --- Utility Functions ---

function escapeHTML(text) {
    if (!text) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function containsHtmlTags(text) {
    return /<[^>]+>/.test(text);
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconClass = 'ph-info';
    if (type === 'success') iconClass = 'ph-check-circle';
    if (type === 'error') iconClass = 'ph-warning-circle';

    toast.innerHTML = `
        <i class="ph ${iconClass}"></i>
        <span>${escapeHTML(message)}</span>
    `;

    toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('hiding');
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
    }, 3000);
}

function setLoading(isLoading) {
    const btnText = submitBtn.querySelector('span');
    const btnIcon = submitBtn.querySelector('i');
    
    if (isLoading) {
        submitBtn.disabled = true;
        btnText.textContent = 'Processing...';
        btnIcon.className = 'ph ph-spinner ph-spin';
    } else {
        submitBtn.disabled = false;
        btnText.textContent = editId ? 'Update Contact' : 'Add Contact';
        btnIcon.className = editId ? 'ph ph-check' : 'ph ph-arrow-right';
    }
}

// --- Core CRUD Logic ---

async function loadUsers(highlightId = null) {
    try {
        const response = await apiFetch('/users');
        const users = await response.json();

        userTable.innerHTML = '';
        userCount.textContent = users.length;

        if (users.length === 0) {
            emptyState.style.display = 'block';
            document.querySelector('table').style.display = 'none';
        } else {
            emptyState.style.display = 'none';
            document.querySelector('table').style.display = 'table';

            users.forEach(user => {
                const tr = document.createElement('tr');
                if (highlightId === user.id) {
                    tr.classList.add('row-new');
                }

                tr.innerHTML = `
                    <td>#${escapeHTML(user.id)}</td>
                    <td style="font-weight: 500;">${escapeHTML(user.name)}</td>
                    <td>
                        <div class="contact-info">
                            <span>${escapeHTML(user.mobile)}</span>
                            <span class="contact-email">${escapeHTML(user.email || '')}</span>
                        </div>
                    </td>
                    <td>${escapeHTML(user.address)}</td>
                    <td>
                        <div class="action-btns">
                            <button type="button" class="icon-btn edit" onclick="editUser(${user.id})" title="Edit Contact">
                                <i class="ph ph-pencil-simple"></i>
                            </button>
                            <button type="button" class="icon-btn delete" onclick="deleteUser(${user.id})" title="Delete Contact">
                                <i class="ph ph-trash"></i>
                            </button>
                        </div>
                    </td>
                `;
                userTable.appendChild(tr);
            });
        }
    } catch (error) {
        if(error.message !== 'Unauthorized') {
            showToast('Error loading contacts data.', 'error');
            console.error(error);
        }
    }
}

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const user = {
        name: document.getElementById('name').value.trim(),
        mobile: document.getElementById('mobile').value.trim(),
        email: document.getElementById('email').value.trim(),
        address: document.getElementById('address').value.trim()
    };

    if (containsHtmlTags(user.name) || containsHtmlTags(user.address)) {
        showToast('HTML tags are not allowed in inputs.', 'error');
        return;
    }

    const digits = user.mobile.replace(/\D/g, '');
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    
    if (digits.length !== 10) {
        showToast('Mobile must contain exactly 10 digits.', 'error');
        return;
    }
    if (!emailRe.test(user.email)) {
        showToast('Please enter a valid email address.', 'error');
        return;
    }

    setLoading(true);

    try {
        let savedUser;
        if (editId) {
            const res = await apiFetch(`/users/${editId}`, {
                method: 'PUT',
                body: JSON.stringify(user)
            });
            if (!res.ok) throw new Error('Update failed');
            savedUser = await res.json();
            showToast('Contact updated successfully!', 'success');
        } else {
            const res = await apiFetch('/users', {
                method: 'POST',
                body: JSON.stringify(user)
            });
            if (!res.ok) throw new Error('Creation failed');
            savedUser = await res.json();
            showToast('Contact added successfully!', 'success');
        }

        resetForm();
        loadUsers(savedUser.id);
    } catch (error) {
        if(error.message !== 'Unauthorized') showToast(error.message || 'An error occurred.', 'error');
    } finally {
        setLoading(false);
    }
});

async function deleteUser(id) {
    if (!confirm('Are you sure you want to delete this contact?')) return;

    try {
        const res = await apiFetch(`/users/${id}`, {
            method: 'DELETE'
        });
        if (!res.ok) throw new Error('Failed to delete');
        
        showToast('Contact deleted successfully.', 'info');
        loadUsers();
    } catch (error) {
        if(error.message !== 'Unauthorized') showToast('Error deleting contact.', 'error');
    }
}

async function editUser(id) {
    try {
        const res = await apiFetch(`/users/${id}`);
        if (!res.ok) throw new Error('Failed to fetch contact details');
        const user = await res.json();

        document.getElementById('name').value = user.name || '';
        document.getElementById('mobile').value = user.mobile || '';
        document.getElementById('email').value = user.email || '';
        document.getElementById('address').value = user.address || '';

        editId = id;
        formTitle.textContent = 'Edit Contact';
        submitBtn.querySelector('span').textContent = 'Update Contact';
        submitBtn.querySelector('i').className = 'ph ph-check';
        cancelBtn.style.display = 'flex';
        
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
        if(error.message !== 'Unauthorized') showToast('Error loading contact details.', 'error');
    }
}

function resetForm() {
    form.reset();
    editId = null;
    formTitle.textContent = 'Add New Contact';
    submitBtn.querySelector('span').textContent = 'Add Contact';
    submitBtn.querySelector('i').className = 'ph ph-arrow-right';
    cancelBtn.style.display = 'none';
}

cancelBtn.addEventListener('click', resetForm);

// Initial Load
document.addEventListener('DOMContentLoaded', () => {
    checkAuth();
});
