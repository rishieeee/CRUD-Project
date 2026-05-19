const form = document.getElementById('userForm');
const userTable = document.getElementById('userTable');

// Load Users
async function loadUsers() {
    const response = await fetch('/users');
    const users = await response.json();

    userTable.innerHTML = '';

    users.forEach(user => {
        userTable.innerHTML += `
            <tr>
                <td>${user.id}</td>
                <td>${user.name}</td>
                <td>${user.mobile}</td>
                <td>${user.address}</td>
                <td>
                    <button onclick="deleteUser(${user.id})">Delete</button>
                </td>
            </tr>
                    `;
    });
}

// Add User
form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const user = {
        name: document.getElementById('name').value,
        mobile: document.getElementById('mobile').value,
        address: document.getElementById('address').value
    };

    await fetch('/users', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(user)
          });

    form.reset();
    loadUsers();
});

// Delete User
async function deleteUser(id) {
    await fetch(`/users/${id}`, {
        method: 'DELETE'
    });

    loadUsers();
}

loadUsers();