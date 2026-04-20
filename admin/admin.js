// ─────────────────────────────────────────────
//  CarPool Admin Dashboard — admin.js
// ─────────────────────────────────────────────

const API = `http://${window.location.hostname || 'localhost'}:5000/api`;
let token = localStorage.getItem('adminToken') || null;
let allUsers = [];
let allDrivers = [];
let statsData = {};
let usersPage = 1;
let ridesPage = 1;

// ── Boot ──────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  if (token) {
    showDashboard();
  }
});

// ── Auth ──────────────────────────────────────
async function adminLogin() {
  const email = document.getElementById('adminEmail').value.trim();
  const password = document.getElementById('adminPassword').value.trim();
  const errEl = document.getElementById('loginError');
  errEl.style.display = 'none';

  try {
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();

    if (!res.ok) throw new Error(data.message || 'Login failed');
    // For now any valid login gets admin access; in production restrict by role
    token = data.token;
    localStorage.setItem('adminToken', token);
    document.getElementById('adminLabel').textContent = data.user.name;
    showDashboard();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
}

function logout() {
  token = null;
  localStorage.removeItem('adminToken');
  document.getElementById('dashboard').style.display = 'none';
  document.getElementById('loginPage').style.display = 'flex';
}

function showDashboard() {
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('dashboard').style.display = 'flex';
  loadOverview();
}

// ── Navigation ────────────────────────────────
function showSection(name) {
  ['overview', 'users', 'rides', 'drivers'].forEach(s => {
    document.getElementById(`section-${s}`).style.display = s === name ? 'block' : 'none';
  });
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  event.currentTarget.classList.add('active');

  const titles = { overview: 'Overview', users: 'Users', rides: 'Rides', drivers: 'Drivers' };
  document.getElementById('pageTitle').textContent = titles[name];

  if (name === 'overview') loadOverview();
  if (name === 'users') loadUsers(1);
  if (name === 'rides') loadRides(1);
  if (name === 'drivers') loadDrivers();
}

// ── API helper ────────────────────────────────
async function apiFetch(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...opts.headers },
  });
  if (!res.ok) throw new Error((await res.json()).message || 'API error');
  return res.json();
}

// ── Overview ──────────────────────────────────
async function loadOverview() {
  try {
    const data = await apiFetch('/admin/stats');
    statsData = data;
    renderStats(data);

    // Also fetch rides for chart breakdown
    const ridesData = await apiFetch('/admin/rides?limit=200');
    renderCharts(data, ridesData.rides || []);
  } catch (err) {
    document.getElementById('statGrid').innerHTML =
      `<p style="color:#EF4444;padding:16px;">Error loading stats: ${err.message}</p>`;
  }
}

function renderStats(d) {
  const cards = [
    { label: 'Total Users', value: d.totalUsers, cls: 'stat-accent' },
    { label: 'Riders', value: d.totalRiders, cls: '' },
    { label: 'Drivers', value: d.totalDrivers, cls: '' },
    { label: 'Total Rides', value: d.totalRides, cls: '' },
    { label: 'Completed', value: d.completedRides, cls: 'stat-green' },
    { label: 'Cancelled', value: d.cancelledRides, cls: 'stat-red' },
    { label: 'Revenue (Rs.)', value: Number(d.totalRevenue || 0).toLocaleString(), cls: 'stat-green' },
  ];

  document.getElementById('statGrid').innerHTML = cards.map(c => `
    <div class="stat-card">
      <div class="stat-label">${c.label}</div>
      <div class="stat-value ${c.cls}">${c.value}</div>
    </div>
  `).join('');
}

function renderCharts(stats, rides) {
  // ── Rides chart (status breakdown via canvas) ──
  const rideCanvas = document.getElementById('rideChart');
  const rCtx = rideCanvas.getContext('2d');
  const statuses = ['completed', 'cancelled', 'in_progress', 'requested', 'negotiating', 'accepted'];
  const statusLabels = ['Completed', 'Cancelled', 'In Progress', 'Requested', 'Negotiating', 'Accepted'];
  const colors = ['#10B981', '#EF4444', '#3B82F6', '#F59E0B', '#8B5CF6', '#6366F1'];
  const counts = statuses.map(s => rides.filter(r => r.status === s).length);
  drawPieChart(rCtx, 300, 180, counts, statusLabels, colors);

  // ── Users chart ──
  const userCanvas = document.getElementById('userChart');
  const uCtx = userCanvas.getContext('2d');
  drawPieChart(uCtx, 300, 180,
    [stats.totalRiders || 0, stats.totalDrivers || 0],
    ['Riders', 'Drivers'],
    ['#6C63FF', '#10B981']
  );
}

function drawPieChart(ctx, w, h, data, labels, colors) {
  const cx = w / 2, cy = h / 2, r = Math.min(cx, cy) - 20;
  const total = data.reduce((a, b) => a + b, 0) || 1;
  let start = -Math.PI / 2;

  ctx.clearRect(0, 0, w, h);

  data.forEach((val, i) => {
    const slice = (val / total) * 2 * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, start + slice);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    start += slice;
  });

  // Centre hole (donut)
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.55, 0, 2 * Math.PI);
  ctx.fillStyle = '#131929';
  ctx.fill();

  // Legend
  ctx.font = '11px Inter, sans-serif';
  labels.forEach((label, i) => {
    const legendY = 14 + i * 18;
    ctx.fillStyle = colors[i];
    ctx.fillRect(0, legendY - 10, 10, 10);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(`${label}: ${data[i]}`, 14, legendY);
  });
}

// ── Users ────────────────────────────────────
async function loadUsers(page = 1) {
  usersPage = page;
  try {
    const data = await apiFetch(`/admin/users?page=${page}&limit=15`);
    allUsers = data.users;
    renderUsersTable(allUsers);
    renderPagination('usersPagination', data.pages, page, loadUsers);
  } catch (err) {
    document.getElementById('usersTableBody').innerHTML =
      `<tr><td colspan="6" style="color:#EF4444;padding:16px;">${err.message}</td></tr>`;
  }
}

function filterUsers() {
  const q = document.getElementById('userSearch').value.toLowerCase();
  const filtered = allUsers.filter(u =>
    u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q)
  );
  renderUsersTable(filtered);
}

function renderUsersTable(users) {
  document.getElementById('usersTableBody').innerHTML = users.map(u => `
    <tr>
      <td><strong>${u.name || '—'}</strong></td>
      <td>${u.email}</td>
      <td>${u.phone || '—'}</td>
      <td><span class="badge badge-${u.role}">${u.role}</span></td>
      <td>${new Date(u.createdAt).toLocaleDateString()}</td>
      <td>
        <button class="action-btn btn-delete" onclick="deleteUser('${u._id}')">Delete</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="6" style="color:#64748B;text-align:center;padding:24px;">No users found.</td></tr>';
}

async function deleteUser(id) {
  if (!confirm('Are you sure you want to delete this user?')) return;
  try {
    await apiFetch(`/admin/users/${id}`, { method: 'DELETE' });
    loadUsers(usersPage);
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

// ── Rides ────────────────────────────────────
async function loadRides(page = 1) {
  ridesPage = page;
  try {
    const data = await apiFetch(`/admin/rides?page=${page}&limit=15`);
    renderRidesTable(data.rides);
    renderPagination('ridesPagination', data.pages, page, loadRides);
  } catch (err) {
    document.getElementById('ridesTableBody').innerHTML =
      `<tr><td colspan="8" style="color:#EF4444;padding:16px;">${err.message}</td></tr>`;
  }
}

function renderRidesTable(rides) {
  document.getElementById('ridesTableBody').innerHTML = rides.map(r => `
    <tr>
      <td style="font-size:11px;color:#64748B;">${r._id.slice(-8)}</td>
      <td>${r.rider?.name || '—'}</td>
      <td>${r.driver?.name || '—'}</td>
      <td style="font-size:12px;">${r.pickup?.address || '—'}</td>
      <td style="font-size:12px;">${r.dropoff?.address || '—'}</td>
      <td><span class="badge badge-${r.status}">${r.status}</span></td>
      <td style="color:#10B981;font-weight:600;">Rs. ${r.finalFare ?? r.offeredFare ?? '—'}</td>
      <td style="font-size:12px;">${new Date(r.createdAt).toLocaleDateString()}</td>
    </tr>
  `).join('') || '<tr><td colspan="8" style="color:#64748B;text-align:center;padding:24px;">No rides found.</td></tr>';
}

// ── Drivers ───────────────────────────────────
async function loadDrivers() {
  try {
    const data = await apiFetch('/admin/users?limit=200');
    allDrivers = (data.users || []).filter(u => u.role === 'driver');
    renderDriversTable(allDrivers);
  } catch (err) {
    document.getElementById('driversTableBody').innerHTML =
      `<tr><td colspan="6" style="color:#EF4444;padding:16px;">${err.message}</td></tr>`;
  }
}

function renderDriversTable(drivers) {
  document.getElementById('driversTableBody').innerHTML = drivers.map(d => `
    <tr>
      <td><strong>${d.name || '—'}</strong></td>
      <td>${d.email}</td>
      <td>${d.phone || '—'}</td>
      <td>${d.vehicle ? `${d.vehicle.make} ${d.vehicle.model} (${d.vehicle.licensePlate})` : '—'}</td>
      <td>
        <span class="badge ${d.isVerified ? 'badge-verified' : 'badge-unverified'}">
          ${d.isVerified ? '✓ Verified' : 'Unverified'}
        </span>
      </td>
      <td>
        ${!d.isVerified
          ? `<button class="action-btn btn-verify" onclick="verifyDriver('${d._id}')">Verify</button>`
          : '<span style="color:#64748B;font-size:12px;">—</span>'
        }
        <button class="action-btn btn-delete" style="margin-left:6px;" onclick="deleteUser('${d._id}')">Remove</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="6" style="color:#64748B;text-align:center;padding:24px;">No drivers found.</td></tr>';
}

async function verifyDriver(id) {
  try {
    await apiFetch(`/admin/drivers/${id}/verify`, { method: 'PATCH' });
    loadDrivers();
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

// ── Pagination helper ─────────────────────────
function renderPagination(containerId, totalPages, currentPage, onPageClick) {
  if (totalPages <= 1) { document.getElementById(containerId).innerHTML = ''; return; }
  let html = '';
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="${onPageClick.name}(${i})">${i}</button>`;
  }
  document.getElementById(containerId).innerHTML = html;
}
