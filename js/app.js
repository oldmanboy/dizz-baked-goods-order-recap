// =============================================================================
// Dizz Baked Goods — Accessible Live Client (Zero Embedded PII / Server-Verified)
// =============================================================================

const MONTH_ORDER = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5, mei: 5,
  jun: 6, june: 6, juni: 6,
  jul: 7, july: 7, juli: 7,
  aug: 8, august: 8, agu: 8, agustus: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, okt: 10, oktober: 10,
  nov: 11, november: 11,
  dec: 12, december: 12, des: 12, desember: 12
};

const ORDERS_PAGE_SIZE = 50;

const VAULT_MONTHS = [
  { key: 'apr', short: 'Apr', full: 'April' },
  { key: 'may', short: 'May', full: 'May' },
  { key: 'jun', short: 'Jun', full: 'June' },
  { key: 'jul', short: 'Jul', full: 'July' },
  { key: 'aug', short: 'Aug', full: 'August' },
  { key: 'sep', short: 'Sep', full: 'September' },
  { key: 'oct', short: 'Oct', full: 'October' },
  { key: 'nov', short: 'Nov', full: 'November' },
  { key: 'dec', short: 'Dec', full: 'December' }
];

const state = {
  apiUrl: '',
  passcode: '',
  role: 'staff',
  activeTab: 'overview',
  vaultSubTab: 'recap',
  selectedVaultMonth: null,
  ordersPage: 1,
  selectedProjYearIdx: 0,
  dailyOrders: [],
  masterData: [],
  directOrders: [],
  vault: null,
  normalizedVault: null,
  charts: {},
  lastFocusedBeforeModal: null
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isFormulaError(val) {
  if (typeof val !== 'string') return false;
  return /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!|ERROR!|NUM!|NULL!)$/.test(val.trim().toUpperCase());
}

function isIgnoredCustomerType(val) {
  if (val === null || val === undefined) return true;
  const cleaned = String(val).trim().replace(/^['"]+|['"]+$/g, '').trim();
  return cleaned === '' || cleaned === '-';
}

function parseNum(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v ?? '').trim();
  if (!s || s === '-' || isFormulaError(s)) return 0;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, '')) || 0;
  return Number(s.replace(/Rp/gi, '').replace(/\s+/g, '').replace(/,+$/, '').replace(/,/g, '')) || 0;
}

function normalizeChartRp(v) {
  const n = parseNum(v);
  if (n > 0 && n < 10000) return n * 1000;
  return n;
}

function formatIDR(n) {
  const num = Math.round(Number(n) || 0);
  if (num < 0) {
    return '-Rp ' + Math.abs(num).toLocaleString('id-ID');
  }
  return 'Rp ' + num.toLocaleString('id-ID');
}

function formatCompactIDR(n) {
  const num = Number(n) || 0;
  const abs = Math.abs(num);
  if (abs >= 1e9) return 'Rp ' + (num / 1e9).toFixed(1) + 'B';
  if (abs >= 1e6) return 'Rp ' + (num / 1e6).toFixed(1) + 'M';
  if (abs >= 1e3) return 'Rp ' + (num / 1e3).toFixed(0) + 'K';
  return formatIDR(num);
}

function formatVaultCell(val) {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'number' && Number.isFinite(val)) return formatIDR(val);
  const str = String(val).trim();
  if (!str || str === '-') return '—';
  if (/^-?[\d.,\s]+$/.test(str)) {
    return formatIDR(parseNum(str));
  }
  return esc(str);
}

function refreshIcons() {
  if (typeof window.lucide !== 'undefined' && window.lucide.createIcons) {
    window.lucide.createIcons();
  }
}

function isElementVisible(el) {
  return Boolean(el && el.offsetParent !== null);
}

function toast(msg, type = 'info') {
  const box = document.getElementById('toastContainer');
  if (!box) return;
  while (box.children.length >= 2) {
    box.firstElementChild.remove();
  }
  const el = document.createElement('div');
  el.className = `toast-item${type === 'error' ? ' is-error' : ''}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function analyzeAlerts(o) {
  const alerts = [];
  [o.sku, o.price, o.totalSales, o.customerName, o.itemVariant].forEach(f => {
    if (isFormulaError(f)) alerts.push({ label: String(f), sev: 'critical' });
  });
  if (!o.customerName || !o.itemVariant) alerts.push({ label: 'Incomplete Row', sev: 'critical' });
  const p = parseNum(o.price);
  if (o.price === null || o.price === '' || p === 0) {
    const isBonus = /bonus|sample/i.test(o.notes || '');
    alerts.push({
      label: isBonus ? 'Rp 0 (Bonus)' : 'Missing Price',
      sev: isBonus ? 'info' : 'critical'
    });
  }
  if (!o.sku) alerts.push({ label: 'Missing SKU', sev: 'warning' });
  return alerts;
}

function getMonthSortRank(label) {
  const parts = String(label || '').trim().split(/\s+/);
  let year = 9999;
  let monthRank = 99;
  parts.forEach(part => {
    const lower = part.toLowerCase();
    if (/^\d{4}$/.test(lower)) {
      year = Number(lower);
    } else if (MONTH_ORDER[lower]) {
      monthRank = MONTH_ORDER[lower];
    }
  });
  return { year, monthRank, raw: String(label || '') };
}

function sortMonthKeys(keys) {
  return [...keys].sort((a, b) => {
    const ra = getMonthSortRank(a);
    const rb = getMonthSortRank(b);
    if (ra.year !== rb.year) return ra.year - rb.year;
    if (ra.monthRank !== rb.monthRank) return ra.monthRank - rb.monthRank;
    return ra.raw.localeCompare(rb.raw);
  });
}

async function fetchOpsData() {
  const icon = document.getElementById('syncIcon');
  const syncBtn = document.getElementById('btnSyncSheet');
  if (icon) icon.classList.add('animate-spin');
  if (syncBtn) syncBtn.disabled = true;

  try {
    const url = `${state.apiUrl}?scope=ops&passcode=${encodeURIComponent(state.passcode)}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Server responded with HTTP ${res.status}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Authentication failed');

    state.role = data.role === 'owner' ? 'owner' : 'staff';
    // Defensive client-side enforcement of Customer Type constraint from handoff rules
    state.dailyOrders = (data.dailyOrders || []).filter(o => !isIgnoredCustomerType(o.customerType));
    state.masterData = data.masterData || [];
    state.directOrders = data.directOrders || [];

    const syncText = document.getElementById('syncText');
    if (syncText) {
      syncText.textContent = 'Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const roleBadge = document.getElementById('roleBadge');
    if (roleBadge) {
      roleBadge.textContent = state.role === 'owner' ? 'Owner' : 'Staff';
      roleBadge.classList.toggle('is-owner', state.role === 'owner');
    }

    populateFilterDropdowns();
    renderAll();
  } finally {
    if (icon) icon.classList.remove('animate-spin');
    if (syncBtn) syncBtn.disabled = false;
  }
}

async function fetchOwnerVault(ownerPass) {
  const url = `${state.apiUrl}?scope=vault&passcode=${encodeURIComponent(ownerPass)}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Server responded with HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Invalid Owner Passcode');
  state.vault = data.vault || {};
  state.vaultSubTab = 'recap';
  state.selectedVaultMonth = null;
  state.selectedProjYearIdx = 0;
  renderVault();
  refreshIcons();
}

function populateFilterDropdowns() {
  // Orders: Channel
  const channelSelect = document.getElementById('filterChannel');
  if (channelSelect) {
    const prev = channelSelect.value;
    const channels = [...new Set(state.dailyOrders.map(o => o.channel).filter(Boolean))].sort();
    channelSelect.innerHTML = '<option value="">All Channels</option>' +
      channels.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (channels.includes(prev)) channelSelect.value = prev;
  }

  // Orders: Customer Type
  const typeSelect = document.getElementById('filterCustomerType');
  if (typeSelect) {
    const prev = typeSelect.value;
    const types = [...new Set(state.dailyOrders.map(o => o.customerType).filter(Boolean))].sort();
    typeSelect.innerHTML = '<option value="">All Customer Types</option>' +
      types.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
    if (types.includes(prev)) typeSelect.value = prev;
  }

  // Direct Invoices: Status
  const statusSelect = document.getElementById('filterDirectStatus');
  if (statusSelect) {
    const prev = statusSelect.value;
    const statuses = [...new Set(state.directOrders.map(d => d.status).filter(Boolean))].sort();
    statusSelect.innerHTML = '<option value="">All Statuses</option>' +
      statuses.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    if (statuses.includes(prev)) statusSelect.value = prev;
  }

  // Catalog: Channel
  const catChSelect = document.getElementById('filterCatalogChannel');
  if (catChSelect) {
    const prev = catChSelect.value;
    const channels = [...new Set(state.masterData.map(m => m.channel).filter(Boolean))].sort();
    catChSelect.innerHTML = '<option value="">All Channels</option>' +
      channels.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (channels.includes(prev)) catChSelect.value = prev;
  }
}

function renderAll() {
  renderOverview();
  renderOrders();
  renderDirect();
  renderCatalog();
  renderVault();
  refreshIcons();
}

function renderOverview() {
  const orders = state.dailyOrders;
  document.getElementById('navOrdersBadge').textContent = orders.length.toLocaleString('id-ID');

  let sales = 0;
  let qty = 0;
  let alertCnt = 0;
  let critCnt = 0;

  orders.forEach(o => {
    sales += parseNum(o.totalSales);
    qty += parseNum(o.qty);
    const al = analyzeAlerts(o);
    if (al.length) alertCnt++;
    if (al.some(a => a.sev === 'critical')) critCnt++;
  });

  document.getElementById('kpiTotalSales').textContent = formatIDR(sales);
  document.getElementById('kpiOrderCountSub').textContent = `${orders.length.toLocaleString('id-ID')} active order rows`;
  document.getElementById('kpiTotalQty').textContent = qty.toLocaleString('id-ID');

  const uniqueInvNumbers = new Set(state.directOrders.map(d => d.number).filter(Boolean));
  const uniqueInvCount = uniqueInvNumbers.size;
  document.getElementById('navDirectBadge').textContent = uniqueInvCount.toLocaleString('id-ID');
  document.getElementById('kpiDirectInvoices').textContent = `${uniqueInvCount.toLocaleString('id-ID')} Invoices`;

  const seenInv = new Set();
  let directTotal = 0;
  state.directOrders.forEach(d => {
    if (d.number && !seenInv.has(d.number)) {
      seenInv.add(d.number);
      directTotal += parseNum(d.grandTotalRaw);
    }
  });
  document.getElementById('kpiDirectTotalSub').textContent = directTotal > 0 ? `${formatIDR(directTotal)} billed` : 'From Direct Order tab';

  document.getElementById('kpiAlertCount').textContent = alertCnt.toLocaleString('id-ID');
  document.getElementById('overviewAlertSummary').textContent = `${critCnt} Critical • ${alertCnt} Total Alerts`;

  // Chronological Monthly Sales Trend
  const distinctYears = [...new Set(orders.map(o => String(o.year || '').trim()).filter(Boolean))];
  const includeYearInLabel = distinctYears.length > 1;
  const mMap = {};
  orders.forEach(o => {
    const m = String(o.month || 'Other').trim();
    const y = String(o.year || '').trim();
    const key = includeYearInLabel && y ? `${y} ${m}` : m;
    mMap[key] = (mMap[key] || 0) + parseNum(o.totalSales);
  });
  const monthLabels = sortMonthKeys(Object.keys(mMap));
  const monthValues = monthLabels.map(k => mMap[k]);

  const monthlySummaryEl = document.getElementById('chartMonthlySummary');
  if (monthlySummaryEl) {
    monthlySummaryEl.textContent = monthLabels.length
      ? 'Monthly sales totals: ' + monthLabels.map((l, i) => `${l}: ${formatIDR(monthValues[i])}`).join('; ')
      : 'No monthly sales data available.';
  }

  // Sales by Channel summary
  const cMap = {};
  orders.forEach(o => {
    const c = o.channel || 'Other';
    cMap[c] = (cMap[c] || 0) + parseNum(o.totalSales);
  });
  const channelLabels = Object.keys(cMap).sort((a, b) => cMap[b] - cMap[a]);
  const channelValues = channelLabels.map(k => cMap[k]);
  const totalChannelSales = channelValues.reduce((acc, v) => acc + v, 0);

  const channelSummaryEl = document.getElementById('chartChannelSummary');
  if (channelSummaryEl) {
    channelSummaryEl.textContent = channelLabels.length
      ? 'Channel sales breakdown: ' + channelLabels.map((l, i) => {
          const pct = totalChannelSales ? ((channelValues[i] / totalChannelSales) * 100).toFixed(1) : '0.0';
          return `${l}: ${formatIDR(channelValues[i])} (${pct}%)`;
        }).join('; ')
      : 'No channel sales data available.';
  }

  renderOverviewCharts();
}

function renderOverviewCharts() {
  if (typeof window.Chart === 'undefined') return;
  const orders = state.dailyOrders;

  const distinctYears = [...new Set(orders.map(o => String(o.year || '').trim()).filter(Boolean))];
  const includeYearInLabel = distinctYears.length > 1;
  const mMap = {};
  orders.forEach(o => {
    const m = String(o.month || 'Other').trim();
    const y = String(o.year || '').trim();
    const key = includeYearInLabel && y ? `${y} ${m}` : m;
    mMap[key] = (mMap[key] || 0) + parseNum(o.totalSales);
  });
  const monthLabels = sortMonthKeys(Object.keys(mMap));
  const monthValues = monthLabels.map(k => mMap[k]);

  const monthlyCanvas = document.getElementById('chartMonthlySales');
  if (isElementVisible(monthlyCanvas)) {
    if (state.charts.monthly) state.charts.monthly.destroy();
    state.charts.monthly = new window.Chart(monthlyCanvas, {
      type: 'bar',
      data: {
        labels: monthLabels,
        datasets: [{
          label: 'Sales (IDR)',
          data: monthValues,
          backgroundColor: '#C47533',
          hoverBackgroundColor: '#A35C22',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => ' ' + formatIDR(ctx.parsed.y)
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: val => formatCompactIDR(val),
              color: '#664F42'
            },
            grid: { color: '#EFE6D8' }
          },
          x: {
            ticks: { color: '#5C3D2E' },
            grid: { display: false }
          }
        }
      }
    });
  }

  const cMap = {};
  orders.forEach(o => {
    const c = o.channel || 'Other';
    cMap[c] = (cMap[c] || 0) + parseNum(o.totalSales);
  });
  const channelLabels = Object.keys(cMap).sort((a, b) => cMap[b] - cMap[a]);
  const channelValues = channelLabels.map(k => cMap[k]);
  const totalChannelSales = channelValues.reduce((acc, v) => acc + v, 0);

  const channelCanvas = document.getElementById('chartChannelShare');
  if (isElementVisible(channelCanvas)) {
    if (state.charts.channel) state.charts.channel.destroy();
    state.charts.channel = new window.Chart(channelCanvas, {
      type: 'doughnut',
      data: {
        labels: channelLabels,
        datasets: [{
          data: channelValues,
          backgroundColor: ['#2C1E16', '#C47533', '#E2A44D', '#5C3D2E', '#3F6B48', '#B33A3A', '#8A6D5B'],
          borderColor: '#FFFFFF',
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '58%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#2C1E16', boxWidth: 12, padding: 14 }
          },
          tooltip: {
            callbacks: {
              label: ctx => {
                const v = ctx.parsed || 0;
                const pct = totalChannelSales ? ((v / totalChannelSales) * 100).toFixed(1) : '0.0';
                return ` ${ctx.label}: ${formatIDR(v)} (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }
}

function renderOrders() {
  const q = (document.getElementById('orderSearch')?.value || '').trim().toLowerCase();
  const chFilter = document.getElementById('filterChannel')?.value || '';
  const typeFilter = document.getElementById('filterCustomerType')?.value || '';
  const alertFilter = document.getElementById('filterAlert')?.value || '';

  const filtered = state.dailyOrders.filter(o => {
    const al = analyzeAlerts(o);
    if (alertFilter === 'critical' && !al.some(a => a.sev === 'critical')) return false;
    if (alertFilter === 'any' && al.length === 0) return false;
    if (chFilter && o.channel !== chFilter) return false;
    if (typeFilter && o.customerType !== typeFilter) return false;
    if (q) {
      const hay = `${o.customerName} ${o.customerType} ${o.itemVariant} ${o.sku} ${o.channel} ${o.notes} ${o.orderDate}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / ORDERS_PAGE_SIZE));
  if (state.ordersPage > totalPages) state.ordersPage = totalPages;
  if (state.ordersPage < 1) state.ordersPage = 1;

  const startIdx = (state.ordersPage - 1) * ORDERS_PAGE_SIZE;
  const pageRows = filtered.slice(startIdx, startIdx + ORDERS_PAGE_SIZE);

  const summaryEl = document.getElementById('ordersResultSummary');
  if (summaryEl) {
    summaryEl.textContent = filtered.length
      ? `Showing ${startIdx + 1}–${startIdx + pageRows.length} of ${filtered.length.toLocaleString('id-ID')} orders`
      : 'Showing 0 matching orders';
  }

  const pageInfo = document.getElementById('ordersPageInfo');
  if (pageInfo) pageInfo.textContent = `Page ${state.ordersPage} of ${totalPages}`;
  const prevBtn = document.getElementById('btnOrdersPrev');
  const nextBtn = document.getElementById('btnOrdersNext');
  if (prevBtn) prevBtn.disabled = state.ordersPage <= 1;
  if (nextBtn) nextBtn.disabled = state.ordersPage >= totalPages;

  const tbody = document.getElementById('ordersTableBody');
  if (!tbody) return;

  if (!pageRows.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">No daily orders match your current filters.</td></tr>';
    return;
  }

  tbody.innerHTML = pageRows.map(o => {
    const al = analyzeAlerts(o);
    const badges = al.length
      ? al.map(a => {
          const cls = a.sev === 'critical'
            ? 'badge-critical'
            : (a.sev === 'warning' ? 'badge-warning' : 'badge-info');
          return `<span class="badge ${cls}">${esc(a.label)}</span>`;
        }).join('')
      : '<span class="badge badge-ok">OK</span>';
    const notesHtml = o.notes ? `<div class="text-muted">${esc(o.notes)}</div>` : '';

    return `<tr>
      <td class="text-muted">#${esc(o.row)}</td>
      <td class="whitespace-nowrap">${esc(o.orderDate || '—')}</td>
      <td class="font-semibold">${esc(o.customerName || '—')}</td>
      <td>${esc(o.customerType || '—')}</td>
      <td>${esc(o.channel || '—')}</td>
      <td>${esc(o.itemVariant || '—')}</td>
      <td class="font-mono">${esc(o.sku || 'blank')}</td>
      <td class="text-right tabular-nums">${esc(o.qty ?? '—')}</td>
      <td class="text-right tabular-nums font-semibold">${o.totalSales !== null && o.totalSales !== '' ? formatIDR(parseNum(o.totalSales)) : '—'}</td>
      <td>${badges}${notesHtml}</td>
    </tr>`;
  }).join('');
}

function renderDirect() {
  const q = (document.getElementById('directSearch')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('filterDirectStatus')?.value || '';

  const map = new Map();
  state.directOrders.forEach(r => {
    const key = r.number || `row-${r.row}`;
    if (!map.has(key)) map.set(key, { ...r, items: [] });
    if (r.productName) map.get(key).items.push(r.productName);
  });

  const invoices = Array.from(map.values()).filter(inv => {
    if (statusFilter && inv.status !== statusFilter) return false;
    if (q) {
      const hay = `${inv.number} ${inv.partnerName} ${inv.items.join(' ')} ${inv.status}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const summaryEl = document.getElementById('directResultSummary');
  if (summaryEl) {
    summaryEl.textContent = `Showing ${invoices.length.toLocaleString('id-ID')} invoices`;
  }

  const tbody = document.getElementById('directTableBody');
  if (!tbody) return;

  if (!invoices.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No direct order invoices match your filters.</td></tr>';
    return;
  }

  tbody.innerHTML = invoices.map(inv => {
    const statusLower = String(inv.status || '').toLowerCase();
    const statusCls = /paid|lunas|done|sent|completed/.test(statusLower)
      ? 'badge-ok'
      : (/overdue|unpaid|cancel/.test(statusLower) ? 'badge-critical' : 'badge-warning');
    return `<tr>
      <td class="font-mono font-semibold whitespace-nowrap">${esc(inv.number || '—')}</td>
      <td class="whitespace-nowrap">${esc(inv.invoiceDate || '—')}</td>
      <td class="whitespace-nowrap">${esc(inv.dueDate || '—')}</td>
      <td class="font-semibold">${esc(inv.partnerName || '—')}</td>
      <td class="text-cocoa">${esc(inv.items.join(', ') || '—')}</td>
      <td class="text-right font-semibold tabular-nums whitespace-nowrap">${formatIDR(parseNum(inv.grandTotalRaw))}</td>
      <td><span class="badge ${statusCls}">${esc(inv.status || 'Unknown')}</span></td>
    </tr>`;
  }).join('');
}

function renderCatalog() {
  const q = (document.getElementById('catalogSearch')?.value || '').trim().toLowerCase();
  const chFilter = document.getElementById('filterCatalogChannel')?.value || '';

  const rows = state.masterData.filter(m => {
    if (chFilter && m.channel !== chFilter) return false;
    if (q) {
      const hay = `${m.channel} ${m.sku} ${m.productLine} ${m.category} ${m.itemVariant} ${m.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const summaryEl = document.getElementById('catalogResultSummary');
  if (summaryEl) {
    summaryEl.textContent = `Showing ${rows.length.toLocaleString('id-ID')} catalog items`;
  }

  const tbody = document.getElementById('catalogTableBody');
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No catalog items match your filters.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.map(m => `<tr>
    <td class="font-semibold">${esc(m.channel || '—')}</td>
    <td class="font-mono text-caramel font-semibold">${esc(m.sku || '—')}</td>
    <td>${esc(m.productLine || '—')}</td>
    <td>${esc(m.category || '—')}</td>
    <td class="font-semibold">${esc(m.itemVariant || '—')}</td>
    <td class="text-right tabular-nums whitespace-nowrap">${formatIDR(m.directPrice)}</td>
    <td class="text-right tabular-nums font-semibold text-sage whitespace-nowrap">${formatIDR(m.resellerPrice)}</td>
    <td class="text-muted">${esc(m.notes || '—')}</td>
  </tr>`).join('');
}

function isTopLevelVaultType(typeName) {
  return /^(direct|b2b|event\/?bazar)/i.test(String(typeName || '').trim());
}

function normalizeVaultData(vault) {
  const rawRows = Array.isArray(vault?.revenueRecap) ? vault.revenueRecap : [];
  const rawMeta = vault?.revenueMeta || {};
  const isTotalRowName = t => String(t || '').trim().toUpperCase() === 'TOTAL';

  const existingTotal = rawRows.find(r => isTotalRowName(r.type));
  const rawTopRows = rawRows.filter(r => !isTotalRowName(r.type) && isTopLevelVaultType(r.type));
  const hasExplicitNov = rawRows.some(r => r.nov !== undefined);
  const probeRows = existingTotal ? [existingTotal] : (rawTopRows.length ? rawTopRows : rawRows);
  const sumKey = (arr, k) => arr.reduce((acc, r) => acc + parseNum(r[k]), 0);

  const pOwner70 = sumKey(probeRows, 'owner70');
  const pInv1 = sumKey(probeRows, 'investor1_15');
  const pInv2 = sumKey(probeRows, 'investor2_15');
  const isShiftedV1 = !hasExplicitNov &&
    vault?.schemaVersion !== 2 &&
    pOwner70 > 0 &&
    Math.abs((pInv1 / pOwner70) - 0.7) < 0.03 &&
    Math.abs((pInv2 / pOwner70) - 0.15) < 0.03;

  const mappedRows = rawRows.map(r => {
    const t = String(r.type || '').trim();
    const isTotal = isTotalRowName(t);
    const isParent = !isTotal && isTopLevelVaultType(t);
    if (isShiftedV1) {
      return {
        type: t,
        apr: r.apr,
        may: r.may,
        jun: r.jun,
        jul: r.jul,
        aug: r.aug,
        sep: r.sep,
        oct: r.oct,
        nov: r.octCost,
        dec: '',
        octCost: r.netProfit,
        netProfit: r.owner70,
        owner70: r.investor1_15,
        investor1_15: r.investor2_15,
        investor2_15: r.investor2_15,
        isTotal,
        isParent
      };
    }
    return {
      type: t,
      apr: r.apr,
      may: r.may,
      jun: r.jun,
      jul: r.jul,
      aug: r.aug,
      sep: r.sep,
      oct: r.oct,
      nov: r.nov ?? '',
      dec: r.dec ?? '',
      octCost: r.octCost,
      netProfit: r.netProfit,
      owner70: r.owner70,
      investor1_15: r.investor1_15,
      investor2_15: r.investor2_15,
      isTotal,
      isParent
    };
  });

  let totalRow = mappedRows.find(r => r.isTotal);
  const rows = [...mappedRows];
  if (!totalRow && rows.length) {
    const sumSource = mappedRows.some(r => r.isParent)
      ? mappedRows.filter(r => r.isParent)
      : mappedRows;
    const sumNorm = key => sumSource.reduce((acc, r) => acc + normalizeChartRp(r[key]), 0);
    const sumRaw = key => sumSource.reduce((acc, r) => acc + parseNum(r[key]), 0);
    totalRow = {
      type: 'TOTAL',
      apr: sumNorm('apr') || '',
      may: sumNorm('may') || '',
      jun: sumNorm('jun') || '',
      jul: sumNorm('jul') || '',
      aug: sumNorm('aug') || '',
      sep: sumNorm('sep') || '',
      oct: sumRaw('oct') || '',
      nov: sumRaw('nov') || '',
      dec: sumRaw('dec') || '',
      octCost: sumRaw('octCost'),
      netProfit: sumRaw('netProfit'),
      owner70: sumRaw('owner70'),
      investor1_15: sumRaw('investor1_15'),
      investor2_15: sumRaw('investor2_15'),
      isTotal: true,
      isParent: false
    };
    rows.push(totalRow);
  } else if (!totalRow) {
    totalRow = {
      type: 'TOTAL',
      apr: 0, may: 0, jun: 0, jul: 0, aug: 0, sep: 0, oct: 0, nov: 0, dec: 0,
      octCost: 0, netProfit: 0, owner70: 0, investor1_15: 0, investor2_15: 0,
      isTotal: true, isParent: false
    };
  }

  let investor1Name = String(rawMeta.investor1Name || '').trim() || 'Investor 1';
  let investor2Name = String(rawMeta.investor2Name || '').trim() || 'Investor 2';
  if (isShiftedV1 && investor1Name === 'Investor 1' && investor2Name && investor2Name !== 'Investor 2') {
    investor1Name = investor2Name;
    investor2Name = 'Investor 2';
  }

  // Clean prorate metadata (ignore leaked pure numeric strings such as '1435110' in v1)
  const rawProrateLabel = String(rawMeta.prorateLabel || '').trim();
  const hasValidProrateLabel = /[a-zA-Z]/.test(rawProrateLabel);
  const cleanMeta = {
    investor1Name,
    investor2Name,
    netMarginRatio: rawMeta.netMarginRatio,
    prorateLabel: hasValidProrateLabel ? rawProrateLabel : '',
    prorateRate: hasValidProrateLabel || /[a-zA-Z:]/.test(String(rawMeta.prorateRate || '')) ? String(rawMeta.prorateRate || '').trim() : '',
    prorateEffective: hasValidProrateLabel || /[a-zA-Z:]/.test(String(rawMeta.prorateEffective || '')) ? String(rawMeta.prorateEffective || '').trim() : '',
    prorateDays: hasValidProrateLabel || /[a-zA-Z:]/.test(String(rawMeta.prorateDays || '')) ? String(rawMeta.prorateDays || '').trim() : '',
    prorateProfit: hasValidProrateLabel ? rawMeta.prorateProfit : null
  };

  const monthlyBreakdowns = (vault && vault.monthlyBreakdowns && typeof vault.monthlyBreakdowns === 'object')
    ? vault.monthlyBreakdowns
    : {};

  return { rows, totalRow, meta: cleanMeta, monthlyBreakdowns, isShiftedV1 };
}

function getVaultActiveMonths(norm) {
  const rows = norm?.rows || [];
  const active = VAULT_MONTHS.filter(m =>
    rows.some(r => {
      const val = r[m.key];
      return val !== null && val !== undefined && String(val).trim() !== '' && String(val).trim() !== '-';
    })
  );
  return active.length ? active : VAULT_MONTHS.slice(0, 7);
}

function computeRowMonthMetrics(row, monthKey, norm) {
  if (!row) {
    return { hasValue: false, revenue: 0, cost: 0, netProfit: 0, owner70: 0, investor1_15: 0, investor2_15: 0, isEstimated: false };
  }

  // 1. October uses explicit sheet recap breakdown columns directly
  if (monthKey === 'oct') {
    const rev = normalizeChartRp(row.oct);
    const hasCostOrProfit = (row.octCost !== '' && row.octCost !== '-' && row.octCost !== null && row.octCost !== undefined) ||
      (row.netProfit !== '' && row.netProfit !== '-' && row.netProfit !== null && row.netProfit !== undefined);
    if (hasCostOrProfit) {
      return {
        hasValue: rev > 0 || parseNum(row.octCost) > 0 || parseNum(row.netProfit) > 0,
        revenue: rev,
        cost: parseNum(row.octCost),
        netProfit: parseNum(row.netProfit),
        owner70: parseNum(row.owner70),
        investor1_15: parseNum(row.investor1_15),
        investor2_15: parseNum(row.investor2_15),
        isEstimated: false
      };
    }
  }

  // 2. Explicit sheet breakdown table (e.g., November Cost & Net Profit Breakdown from Code.gs v2)
  const explicitList = norm?.monthlyBreakdowns?.[monthKey];
  if (Array.isArray(explicitList) && explicitList.length) {
    const targetName = String(row.type || '').trim().toLowerCase();
    const match = explicitList.find(item => String(item.type || '').trim().toLowerCase() === targetName);
    if (match) {
      const rev = normalizeChartRp(match.revenue);
      const cost = parseNum(match.cost);
      const netProfit = parseNum(match.netProfit);
      return {
        hasValue: rev > 0 || cost > 0 || netProfit > 0,
        revenue: rev,
        cost,
        netProfit,
        owner70: parseNum(match.owner70),
        investor1_15: parseNum(match.investor1_15),
        investor2_15: parseNum(match.investor2_15),
        isEstimated: false
      };
    }
  }

  // 3. Total row: sum top-level parent channels (Direct, B2B, Event/Bazar) to avoid double-counting B2B sub-accounts
  if (row.isTotal) {
    const allRows = norm?.rows || [];
    const sumSource = allRows.some(r => r.isParent)
      ? allRows.filter(r => r.isParent)
      : allRows.filter(r => !r.isTotal);

    let revenue = 0;
    let cost = 0;
    let netProfit = 0;
    let owner70 = 0;
    let investor1_15 = 0;
    let investor2_15 = 0;

    sumSource.forEach(src => {
      const m = computeRowMonthMetrics(src, monthKey, norm);
      revenue += m.revenue;
      cost += m.cost;
      netProfit += m.netProfit;
      owner70 += m.owner70;
      investor1_15 += m.investor1_15;
      investor2_15 += m.investor2_15;
    });

    const explicitTotalRev = normalizeChartRp(row[monthKey]);
    if (explicitTotalRev > revenue) {
      revenue = explicitTotalRev;
    }

    return {
      hasValue: revenue > 0 || cost > 0 || netProfit > 0,
      revenue,
      cost,
      netProfit,
      owner70,
      investor1_15,
      investor2_15,
      isEstimated: monthKey !== 'oct' && monthKey !== 'nov'
    };
  }

  // 4. Individual channel/reseller row calculation using sheet rules (Direct/Event 40% cost, B2B/Resellers 60% cost)
  const rawVal = row[monthKey];
  if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '' || String(rawVal).trim() === '-') {
    return { hasValue: false, revenue: 0, cost: 0, netProfit: 0, owner70: 0, investor1_15: 0, investor2_15: 0, isEstimated: false };
  }

  const rev = normalizeChartRp(rawVal);
  if (rev <= 0) {
    return { hasValue: false, revenue: 0, cost: 0, netProfit: 0, owner70: 0, investor1_15: 0, investor2_15: 0, isEstimated: false };
  }

  const costRate = (/^direct$/i.test(row.type) || /^event\/?bazar/i.test(row.type)) ? 0.40 : 0.60;
  const cost = Math.round(rev * costRate);
  const netProfit = rev - cost;
  const owner70 = Math.round(netProfit * 0.70);
  const investor1_15 = Math.round(netProfit * 0.15);
  const investor2_15 = Math.round(netProfit * 0.15);

  return {
    hasValue: true,
    revenue: rev,
    cost,
    netProfit,
    owner70,
    investor1_15,
    investor2_15,
    isEstimated: monthKey !== 'nov'
  };
}

function selectVaultMonth(monthKey) {
  if (!state.normalizedVault) return;
  const activeMonths = getVaultActiveMonths(state.normalizedVault);
  if (!activeMonths.some(m => m.key === monthKey)) return;
  state.selectedVaultMonth = monthKey;
  renderVaultRecapForSelectedMonth();
}

function renderVaultGrowthChart(norm) {
  if (!norm) return;
  const rows = norm.rows || [];
  const totalRow = norm.totalRow || {};
  const directRow = rows.find(r => /^direct$/i.test(r.type)) || {};
  const b2bRow = rows.find(r => /^b2b/i.test(r.type)) || {};

  const chartMonths = getVaultActiveMonths(norm);
  const selectedKey = state.selectedVaultMonth || chartMonths[chartMonths.length - 1]?.key;
  const selectedIdx = Math.max(0, chartMonths.findIndex(m => m.key === selectedKey));

  const titleEl = document.getElementById('vaultGrowthTitle');
  if (titleEl && chartMonths.length) {
    titleEl.textContent = `Monthly Revenue Growth (${chartMonths[0].short} – ${chartMonths[chartMonths.length - 1].short})`;
  }

  const labels = chartMonths.map(m => m.short);
  const b2bSeries = chartMonths.map(m => normalizeChartRp(b2bRow[m.key]));
  const directSeries = chartMonths.map(m => normalizeChartRp(directRow[m.key]));
  const totalSeries = chartMonths.map(m => {
    const tVal = normalizeChartRp(totalRow[m.key]);
    return tVal || (normalizeChartRp(b2bRow[m.key]) + normalizeChartRp(directRow[m.key]));
  });

  const b2bColors = chartMonths.map((_, idx) => idx === selectedIdx ? '#5C3D2E' : 'rgba(92, 61, 46, 0.42)');
  const directColors = chartMonths.map((_, idx) => idx === selectedIdx ? '#C47533' : 'rgba(196, 117, 51, 0.46)');
  const pointRadii = chartMonths.map((_, idx) => idx === selectedIdx ? 7 : 4);
  const pointBgColors = chartMonths.map((_, idx) => idx === selectedIdx ? '#A35C22' : '#2C1E16');
  const pointBorderColors = chartMonths.map((_, idx) => idx === selectedIdx ? '#FFFFFF' : '#2C1E16');
  const pointBorderWidths = chartMonths.map((_, idx) => idx === selectedIdx ? 2.5 : 1);

  const summaryEl = document.getElementById('chartVaultGrowthSummary');
  if (summaryEl) {
    summaryEl.textContent = labels.map((lbl, idx) =>
      `${lbl}${idx === selectedIdx ? ' (selected)' : ''}: B2B ${formatIDR(b2bSeries[idx])}, Direct ${formatIDR(directSeries[idx])}, Total ${formatIDR(totalSeries[idx])}`
    ).join('; ');
  }

  const growthCanvas = document.getElementById('chartVaultGrowth');
  if (!isElementVisible(growthCanvas) || typeof window.Chart === 'undefined') return;

  growthCanvas.onclick = (e) => {
    const currentChart = state.charts.vaultGrowth;
    if (!currentChart) return;
    const months = currentChart._vaultChartMonths || [];
    if (!months.length) return;
    const rect = growthCanvas.getBoundingClientRect();
    const canvasX = e.clientX - rect.left;
    const canvasY = e.clientY - rect.top;
    const xScale = currentChart.scales && currentChart.scales.x;
    const area = currentChart.chartArea;
    if (!xScale || !area) return;
    if (canvasX < xScale.left || canvasX > xScale.right || canvasY < area.top || canvasY > xScale.bottom) {
      return;
    }
    let idx = -1;
    const pts = currentChart.getElementsAtEventForMode(e, 'index', { intersect: false }, true);
    if (pts && pts.length) {
      idx = pts[0].index;
    } else {
      const rawVal = xScale.getValueForPixel(canvasX);
      if (Number.isFinite(rawVal)) {
        idx = Math.max(0, Math.min(months.length - 1, Math.round(rawVal)));
      }
    }
    if (idx >= 0 && months[idx]) {
      selectVaultMonth(months[idx].key);
    }
  };

  growthCanvas.onmousemove = (e) => {
    const currentChart = state.charts.vaultGrowth;
    const xScale = currentChart && currentChart.scales && currentChart.scales.x;
    const area = currentChart && currentChart.chartArea;
    if (!xScale || !area) return;
    const rect = growthCanvas.getBoundingClientRect();
    const canvasX = e.clientX - rect.left;
    const canvasY = e.clientY - rect.top;
    const inInteractiveArea =
      canvasX >= xScale.left && canvasX <= xScale.right &&
      canvasY >= area.top && canvasY <= xScale.bottom;
    growthCanvas.style.cursor = inInteractiveArea ? 'pointer' : 'default';
  };

  const existing = state.charts.vaultGrowth;
  if (existing && existing.data && existing.data.labels.length === labels.length) {
    existing.data.labels = labels;
    existing.data.datasets[0].data = b2bSeries;
    existing.data.datasets[0].backgroundColor = b2bColors;
    existing.data.datasets[1].data = directSeries;
    existing.data.datasets[1].backgroundColor = directColors;
    existing.data.datasets[2].data = totalSeries;
    existing.data.datasets[2].pointRadius = pointRadii;
    existing.data.datasets[2].pointBackgroundColor = pointBgColors;
    existing.data.datasets[2].pointBorderColor = pointBorderColors;
    existing.data.datasets[2].pointBorderWidth = pointBorderWidths;
    existing._vaultChartMonths = chartMonths;
    existing._vaultSelectedIdx = selectedIdx;
    existing.update('none');
    return;
  }

  if (existing) existing.destroy();

  const chart = new window.Chart(growthCanvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'B2B / Reseller',
          data: b2bSeries,
          backgroundColor: b2bColors,
          hoverBackgroundColor: '#472E22',
          borderRadius: 6,
          order: 2
        },
        {
          label: 'Direct',
          data: directSeries,
          backgroundColor: directColors,
          hoverBackgroundColor: '#A35C22',
          borderRadius: 6,
          order: 2
        },
        {
          type: 'line',
          label: 'Total Revenue',
          data: totalSeries,
          borderColor: '#2C1E16',
          backgroundColor: '#2C1E16',
          borderWidth: 2.5,
          pointRadius: pointRadii,
          pointHoverRadius: 7,
          pointBackgroundColor: pointBgColors,
          pointBorderColor: pointBorderColors,
          pointBorderWidth: pointBorderWidths,
          tension: 0.32,
          fill: false,
          order: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: '#2C1E16', boxWidth: 14, padding: 16 }
        },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: ${formatIDR(ctx.parsed.y)}`
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: val => formatCompactIDR(val),
            color: '#664F42'
          },
          grid: { color: '#EFE6D8' }
        },
        x: {
          ticks: {
            color: ctx => {
              const sel = (ctx && ctx.chart && typeof ctx.chart._vaultSelectedIdx === 'number')
                ? ctx.chart._vaultSelectedIdx
                : selectedIdx;
              return ctx.index === sel ? '#2C1E16' : '#7A6254';
            },
            font: ctx => {
              const sel = (ctx && ctx.chart && typeof ctx.chart._vaultSelectedIdx === 'number')
                ? ctx.chart._vaultSelectedIdx
                : selectedIdx;
              return {
                weight: ctx.index === sel ? '700' : '500',
                size: ctx.index === sel ? 13 : 12
              };
            }
          },
          grid: { display: false }
        }
      }
    }
  });
  chart._vaultChartMonths = chartMonths;
  chart._vaultSelectedIdx = selectedIdx;
  state.charts.vaultGrowth = chart;
}

function renderVaultRecapForSelectedMonth() {
  const norm = state.normalizedVault;
  if (!norm) return;

  const { rows, totalRow: tot, meta } = norm;
  const inv1Label = meta.investor1Name || 'Investor 1';
  const inv2Label = meta.investor2Name || 'Investor 2';
  const activeMonths = getVaultActiveMonths(norm);

  if (!state.selectedVaultMonth || !activeMonths.some(m => m.key === state.selectedVaultMonth)) {
    const withRevenue = activeMonths.filter(m => normalizeChartRp(tot[m.key]) > 0);
    const defaultM = withRevenue.length ? withRevenue[withRevenue.length - 1] : activeMonths[activeMonths.length - 1];
    state.selectedVaultMonth = defaultM ? defaultM.key : 'oct';
  }

  const selectedKey = state.selectedVaultMonth;
  const selectedIdx = activeMonths.findIndex(m => m.key === selectedKey);
  const mDef = activeMonths[selectedIdx] || VAULT_MONTHS[6];

  // 1. Month selector radio pills
  const selectorEl = document.getElementById('vaultMonthSelector');
  if (selectorEl) {
    selectorEl.innerHTML = activeMonths.map(m => {
      const isActive = m.key === selectedKey;
      return `<button
        type="button"
        role="radio"
        aria-checked="${isActive ? 'true' : 'false'}"
        tabindex="${isActive ? '0' : '-1'}"
        data-vault-month="${esc(m.key)}"
        class="month-pill-btn${isActive ? ' active' : ''}"
      >${esc(m.short)}</button>`;
    }).join('');

    const pillBtns = Array.from(selectorEl.querySelectorAll('[data-vault-month]'));
    pillBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => selectVaultMonth(btn.dataset.vaultMonth));
      btn.addEventListener('keydown', e => {
        let nextIdx = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % pillBtns.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + pillBtns.length) % pillBtns.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = pillBtns.length - 1;
        if (nextIdx !== null) {
          e.preventDefault();
          const targetKey = pillBtns[nextIdx].dataset.vaultMonth;
          selectVaultMonth(targetKey);
          const freshBtn = selectorEl.querySelector(`[data-vault-month="${targetKey}"]`);
          if (freshBtn) freshBtn.focus();
        }
      });
    });
  }

  // 2. Dynamic KPI Cards for selected month
  const totM = computeRowMonthMetrics(tot, selectedKey, norm);
  let netMarginPct = totM.revenue > 0 ? (totM.netProfit / totM.revenue) * 100 : 0;
  if (selectedKey === 'oct' && !netMarginPct && meta.netMarginRatio !== null && meta.netMarginRatio !== undefined && meta.netMarginRatio !== '') {
    const ratioNum = Number(meta.netMarginRatio);
    if (Number.isFinite(ratioNum)) {
      netMarginPct = ratioNum <= 1 ? ratioNum * 100 : ratioNum;
    }
  }

  let momHtml = '';
  if (selectedIdx > 0) {
    const prevDef = activeMonths[selectedIdx - 1];
    const prevM = computeRowMonthMetrics(tot, prevDef.key, norm);
    if (prevM.revenue > 0 && totM.revenue > 0) {
      const pct = ((totM.revenue - prevM.revenue) / prevM.revenue) * 100;
      const cls = pct >= 0 ? 'mom-up' : 'mom-down';
      const sign = pct >= 0 ? '+' : '';
      momHtml = ` <span class="${cls}">• ${sign}${pct.toFixed(1)}% vs ${esc(prevDef.short)}</span>`;
    }
  }

  const invPrimaryText = totM.investor1_15 === totM.investor2_15
    ? `${formatIDR(totM.investor1_15)} each`
    : `${formatIDR(totM.investor1_15)} / ${formatIDR(totM.investor2_15)}`;
  const prorateSuffix = selectedKey === 'oct' && meta.prorateProfit !== null && meta.prorateProfit !== undefined && meta.prorateProfit !== ''
    ? ` • Prorate: ${formatIDR(parseNum(meta.prorateProfit))}`
    : '';
  const marginNote = totM.isEstimated ? ' • 40%/60% model' : '';

  document.getElementById('vaultSummaryGrid').innerHTML = `
    <div class="bakery-card kpi-card">
      <span class="kpi-label">${esc(mDef.short)} Gross Revenue</span>
      <p class="kpi-value tabular-nums">${formatIDR(totM.revenue)}</p>
      <span class="kpi-sub">${esc(mDef.short)} Cost: ${formatIDR(totM.cost)}${momHtml}</span>
    </div>
    <div class="bakery-card kpi-card">
      <span class="kpi-label">${esc(mDef.short)} Net Profit</span>
      <p class="kpi-value is-sage tabular-nums">${formatIDR(totM.netProfit)}</p>
      <span class="kpi-sub">Net Margin: ${netMarginPct.toFixed(2)}%${esc(marginNote)}</span>
    </div>
    <div class="bakery-card kpi-card">
      <span class="kpi-label">Owner Share (70%)</span>
      <p class="kpi-value is-caramel tabular-nums">${formatIDR(totM.owner70)}</p>
      <span class="kpi-sub">From ${esc(mDef.full)} net profit</span>
    </div>
    <div class="bakery-card kpi-card">
      <span class="kpi-label">Investor Split (15% each)</span>
      <p class="kpi-value tabular-nums">${esc(invPrimaryText)}</p>
      <span class="kpi-sub">${esc(inv1Label)} (15%) &amp; ${esc(inv2Label)} (15%)${esc(prorateSuffix)}</span>
    </div>`;

  // 3. Optional October Prorate note
  const metaParts = [];
  if (selectedKey === 'oct' && meta.prorateLabel) {
    const bits = [meta.prorateLabel, meta.prorateRate, meta.prorateEffective, meta.prorateDays].filter(Boolean).map(esc);
    const profitStr = meta.prorateProfit !== null && meta.prorateProfit !== undefined && meta.prorateProfit !== ''
      ? ` &rarr; <strong>${formatIDR(parseNum(meta.prorateProfit))}</strong>`
      : '';
    metaParts.push(`<span>${bits.join(' &bull; ')}${profitStr}</span>`);
  }
  const metaBox = document.getElementById('vaultMetaNote');
  if (metaBox) {
    if (metaParts.length) {
      metaBox.innerHTML = metaParts.join('');
      metaBox.hidden = false;
    } else {
      metaBox.hidden = true;
    }
  }

  // 4. Dynamic Revenue Recap Table with clickable month column headers
  const headEl = document.getElementById('vaultRecapHead');
  headEl.innerHTML = `
    <tr>
      <th scope="col">Customer Type</th>
      ${activeMonths.map(m => {
        const isSel = m.key === selectedKey;
        return `<th scope="col" class="text-right">
          <button
            type="button"
            class="th-month-btn${isSel ? ' active' : ''}"
            data-select-month="${esc(m.key)}"
            aria-pressed="${isSel ? 'true' : 'false'}"
            title="Show ${esc(m.full)} KPIs & breakdown"
          >${esc(m.short)}</button>
        </th>`;
      }).join('')}
      <th scope="col" class="text-right">${esc(mDef.short)} Cost</th>
      <th scope="col" class="text-right">${esc(mDef.short)} Net Profit</th>
      <th scope="col" class="text-right">Owner 70%</th>
      <th scope="col" class="text-right">${esc(inv1Label)} (15%)</th>
      <th scope="col" class="text-right">${esc(inv2Label)} (15%)</th>
    </tr>`;

  headEl.querySelectorAll('[data-select-month]').forEach(btn => {
    btn.addEventListener('click', () => selectVaultMonth(btn.dataset.selectMonth));
  });

  if (!rows.length) {
    document.getElementById('vaultRecapBody').innerHTML =
      `<tr><td colspan="${activeMonths.length + 6}" class="empty-cell">No Revenue Recap rows returned.</td></tr>`;
  } else {
    document.getElementById('vaultRecapBody').innerHTML = rows.map(r => {
      const rowCls = r.isTotal
        ? 'is-total-row'
        : (r.isParent ? 'is-parent-row' : 'is-subaccount-row');
      const rm = computeRowMonthMetrics(r, selectedKey, norm);
      const showBreakdown = rm.hasValue;
      return `<tr class="${rowCls}">
        <td>${esc(r.type)}</td>
        ${activeMonths.map(m => {
          const selCls = m.key === selectedKey ? ' is-selected-month-col' : '';
          return `<td class="text-right tabular-nums whitespace-nowrap${selCls}">${formatVaultCell(r[m.key])}</td>`;
        }).join('')}
        <td class="text-right tabular-nums whitespace-nowrap">${showBreakdown ? formatIDR(rm.cost) : '—'}</td>
        <td class="text-right tabular-nums whitespace-nowrap text-sage">${showBreakdown ? formatIDR(rm.netProfit) : '—'}</td>
        <td class="text-right tabular-nums whitespace-nowrap text-caramel">${showBreakdown ? formatIDR(rm.owner70) : '—'}</td>
        <td class="text-right tabular-nums whitespace-nowrap">${showBreakdown ? formatIDR(rm.investor1_15) : '—'}</td>
        <td class="text-right tabular-nums whitespace-nowrap">${showBreakdown ? formatIDR(rm.investor2_15) : '—'}</td>
      </tr>`;
    }).join('');
  }

  // 5. Update chart active highlight
  if (state.vaultSubTab === 'recap') {
    renderVaultGrowthChart(norm);
  }
}

function switchVaultSubTab(subTab, focusTab = false) {
  state.vaultSubTab = subTab === 'projection' ? 'projection' : 'recap';
  const recapView = document.getElementById('vaultRecapView');
  const projView = document.getElementById('vaultProjectionView');
  if (recapView) recapView.hidden = state.vaultSubTab !== 'recap';
  if (projView) projView.hidden = state.vaultSubTab !== 'projection';

  document.querySelectorAll('.vault-subtab-group [role="tab"]').forEach(btn => {
    const active = btn.dataset.vaultSubtab === state.vaultSubTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.setAttribute('tabindex', active ? '0' : '-1');
    if (active && focusTab) btn.focus();
  });

  if (state.vault) {
    if (state.vaultSubTab === 'recap' && state.normalizedVault) {
      renderVaultGrowthChart(state.normalizedVault);
    } else if (state.vaultSubTab === 'projection') {
      renderProjections();
    }
  }
}

function renderVault() {
  const locked = !state.vault;
  const lockedBox = document.getElementById('vaultLockedBox');
  const contentBox = document.getElementById('vaultContent');
  const quickUnlockBtn = document.getElementById('btnVaultQuickUnlock');
  const navVaultIcon = document.getElementById('navVaultIcon');

  if (lockedBox) lockedBox.hidden = !locked;
  if (contentBox) contentBox.hidden = locked;
  if (quickUnlockBtn) quickUnlockBtn.hidden = !(locked && state.role === 'owner');
  if (navVaultIcon) {
    const freshIcon = document.createElement('i');
    freshIcon.id = 'navVaultIcon';
    freshIcon.setAttribute('data-lucide', locked ? 'lock' : 'unlock');
    freshIcon.setAttribute('width', '15');
    freshIcon.setAttribute('height', '15');
    freshIcon.setAttribute('aria-hidden', 'true');
    navVaultIcon.replaceWith(freshIcon);
  }

  if (locked) {
    state.normalizedVault = null;
    state.selectedVaultMonth = null;
    if (state.charts.vaultGrowth) {
      state.charts.vaultGrowth.destroy();
      state.charts.vaultGrowth = null;
    }
    if (state.charts.projection) {
      state.charts.projection.destroy();
      state.charts.projection = null;
    }
    return;
  }

  state.normalizedVault = normalizeVaultData(state.vault);
  renderVaultRecapForSelectedMonth();
  switchVaultSubTab(state.vaultSubTab);
}

function renderProjections() {
  const projSection = document.getElementById('vaultProjectionsSection');
  const proj = state.vault && state.vault.projections;
  if (!projSection || !proj || !Array.isArray(proj.years) || !proj.years.length) {
    if (projSection) projSection.hidden = true;
    return;
  }
  projSection.hidden = false;

  const modalAwalEl = document.getElementById('projModalAwal');
  if (modalAwalEl) {
    modalAwalEl.textContent = `Modal Awal: ${formatIDR(parseNum(proj.modalAwal))}`;
  }

  if (state.selectedProjYearIdx >= proj.years.length) state.selectedProjYearIdx = 0;

  const selectorEl = document.getElementById('projYearSelector');
  selectorEl.innerHTML = proj.years.map((y, idx) => `
    <button
      type="button"
      class="year-tab-btn${idx === state.selectedProjYearIdx ? ' active' : ''}"
      data-proj-year="${idx}"
      aria-pressed="${idx === state.selectedProjYearIdx ? 'true' : 'false'}"
    >${esc(y.label)}</button>`).join('');

  selectorEl.querySelectorAll('[data-proj-year]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedProjYearIdx = Number(btn.dataset.projYear) || 0;
      renderProjections();
    });
  });

  const yr = proj.years[state.selectedProjYearIdx];
  const rawMonths = Array.isArray(yr.months) ? yr.months : [];

  // Use metric occupancy first so Year 3 (6 Mo) drops trailing blank months even if month headers remain populated
  let activeIndices = [];
  for (let i = 0; i < 12; i++) {
    const hasMetric = [yr.omzet, yr.cogs, yr.netProfit, yr.owner70].some(arr => {
      if (!Array.isArray(arr)) return false;
      const val = arr[i];
      return val !== null && val !== undefined && String(val).trim() !== '' && String(val).trim() !== '-';
    });
    if (hasMetric) activeIndices.push(i);
  }
  if (!activeIndices.length) {
    for (let i = 0; i < 12; i++) {
      const mName = String(rawMonths[i] ?? '').trim();
      if (mName && mName.toLowerCase() !== 'undefined' && mName !== '-') {
        activeIndices.push(i);
      }
    }
  }
  if (!activeIndices.length) {
    for (let i = 0; i < rawMonths.length; i++) activeIndices.push(i);
  }

  const monthLabels = activeIndices.map(i => {
    const lbl = String(rawMonths[i] ?? '').trim();
    return lbl || `M${i + 1}`;
  });
  const omzetVals = activeIndices.map(i => parseNum(yr.omzet?.[i]));
  const profitVals = activeIndices.map(i => parseNum(yr.netProfit?.[i]));

  const sumMetric = arr => {
    if (Array.isArray(arr) && arr[12] !== undefined && arr[12] !== null && String(arr[12]).trim() !== '') {
      return parseNum(arr[12]);
    }
    return activeIndices.reduce((sum, i) => sum + parseNum(arr?.[i]), 0);
  };

  const totOmzet = sumMetric(yr.omzet);
  const totCogs = sumMetric(yr.cogs);
  const totProfit = sumMetric(yr.netProfit);
  const totOwner = sumMetric(yr.owner70);
  const totInv1 = sumMetric(yr.investor1);
  const totInv2 = sumMetric(yr.investor2);
  const marginPct = totOmzet > 0 ? ((totProfit / totOmzet) * 100).toFixed(1) : '0.0';

  const cleanMeta = (state.normalizedVault && state.normalizedVault.meta) || state.vault.revenueMeta || {};
  const inv1Name = cleanMeta.investor1Name || 'Investor 1';
  const inv2Name = cleanMeta.investor2Name || 'Investor 2';

  const projSummaryGrid = document.getElementById('projSummaryGrid');
  if (projSummaryGrid) {
    projSummaryGrid.innerHTML = `
      <div class="bakery-card kpi-card">
        <span class="kpi-label">${esc(yr.label)} Omzet</span>
        <p class="kpi-value tabular-nums">${formatIDR(totOmzet)}</p>
        <span class="kpi-sub">COGS: ${formatIDR(totCogs)}</span>
      </div>
      <div class="bakery-card kpi-card">
        <span class="kpi-label">${esc(yr.label)} Net Profit</span>
        <p class="kpi-value is-sage tabular-nums">${formatIDR(totProfit)}</p>
        <span class="kpi-sub">Projected Margin: ${esc(marginPct)}%</span>
      </div>
      <div class="bakery-card kpi-card">
        <span class="kpi-label">Owner Share (70%)</span>
        <p class="kpi-value is-caramel tabular-nums">${formatIDR(totOwner)}</p>
        <span class="kpi-sub">Cumulative ${esc(yr.label)}</span>
      </div>
      <div class="bakery-card kpi-card">
        <span class="kpi-label">Investor Split (15% each)</span>
        <p class="kpi-value tabular-nums">${formatIDR(totInv1)} each</p>
        <span class="kpi-sub">${esc(inv1Name)} &amp; ${esc(inv2Name)} (Inv 2: ${formatIDR(totInv2)})</span>
      </div>`;
  }

  const summaryEl = document.getElementById('chartProjectionSummary');
  if (summaryEl) {
    summaryEl.textContent = `${yr.label} projection: ` + monthLabels.map((m, idx) =>
      `${m}: Omzet ${formatIDR(omzetVals[idx])}, Net Profit ${formatIDR(profitVals[idx])}`
    ).join('; ');
  }

  const projCanvas = document.getElementById('chartProjection');
  if (projCanvas) {
    projCanvas.setAttribute('aria-label', `${yr.label} projected monthly revenue and net profit chart`);
  }
  if (isElementVisible(projCanvas) && typeof window.Chart !== 'undefined') {
    if (state.charts.projection) state.charts.projection.destroy();
    state.charts.projection = new window.Chart(projCanvas, {
      type: 'bar',
      data: {
        labels: monthLabels,
        datasets: [
          {
            label: 'Omzet (Revenue)',
            data: omzetVals,
            backgroundColor: '#C47533',
            borderRadius: 6,
            order: 2
          },
          {
            type: 'line',
            label: 'Net Profit',
            data: profitVals,
            borderColor: '#3F6B48',
            backgroundColor: '#3F6B48',
            borderWidth: 2.5,
            pointRadius: 4,
            tension: 0.25,
            order: 1
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#2C1E16', boxWidth: 12, padding: 14 }
          },
          tooltip: {
            callbacks: {
              label: ctx => ` ${ctx.dataset.label}: ${formatIDR(ctx.parsed.y)}`
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: val => formatCompactIDR(val),
              color: '#664F42'
            },
            grid: { color: '#EFE6D8' }
          },
          x: {
            ticks: { color: '#5C3D2E' },
            grid: { display: false }
          }
        }
      }
    });
  }

  const inv1Label = `${inv1Name} (15%)`;
  const inv2Label = `${inv2Name} (15%)`;

  document.getElementById('projTableHead').innerHTML = `
    <tr>
      <th scope="col">Metric (${esc(yr.label)})</th>
      ${monthLabels.map(m => `<th scope="col" class="text-right">${esc(m)}</th>`).join('')}
      <th scope="col" class="text-right">Total</th>
    </tr>`;

  const metricRows = [
    { label: 'Omzet (Revenue)', arr: yr.omzet, cls: 'font-semibold' },
    { label: 'COGS', arr: yr.cogs, cls: 'text-cocoa' },
    { label: 'Net Profit', arr: yr.netProfit, cls: 'font-semibold text-sage' },
    { label: 'Owner (70%)', arr: yr.owner70, cls: 'font-semibold text-caramel' },
    { label: inv1Label, arr: yr.investor1, cls: '' },
    { label: inv2Label, arr: yr.investor2, cls: '' }
  ];

  document.getElementById('projTableBody').innerHTML = metricRows.map(row => {
    const arr = Array.isArray(row.arr) ? row.arr : [];
    const totalVal = sumMetric(arr);
    return `<tr>
      <td class="font-semibold whitespace-nowrap">${esc(row.label)}</td>
      ${activeIndices.map(i => `<td class="text-right tabular-nums whitespace-nowrap ${row.cls}">${formatIDR(parseNum(arr[i]))}</td>`).join('')}
      <td class="text-right tabular-nums whitespace-nowrap font-bold ${row.cls}">${formatIDR(totalVal)}</td>
    </tr>`;
  }).join('');
}

function switchTab(tab, focusTab = false) {
  state.activeTab = tab;
  document.querySelectorAll('.view-section').forEach(section => {
    const isTarget = section.id === `view-${tab}`;
    section.hidden = !isTarget;
  });
  document.querySelectorAll('.primary-nav [role="tab"]').forEach(btn => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.setAttribute('tabindex', active ? '0' : '-1');
    if (active && focusTab) btn.focus();
  });

  if (tab === 'overview') {
    renderOverviewCharts();
  } else if (tab === 'vault' && state.vault) {
    if (state.vaultSubTab === 'projection') {
      renderProjections();
    } else if (state.normalizedVault) {
      renderVaultGrowthChart(state.normalizedVault);
    }
  }
}

// =============================================================================
// Multi-Line Order Modal + WhatsApp Summary
// =============================================================================

function getUniqueVariants() {
  return [...new Set(state.masterData.map(m => m.itemVariant).filter(Boolean))];
}

function getSuggestedItemMatch(variant) {
  const channel = document.getElementById('ordChannel')?.value || '';
  return (
    state.masterData.find(m => m.itemVariant === variant && m.channel === channel) ||
    state.masterData.find(m => m.itemVariant === variant) ||
    null
  );
}

function getSuggestedPrice(variant) {
  const isRes = document.getElementById('ordCustomerType')?.value === 'Reseller';
  const match = getSuggestedItemMatch(variant);
  if (!match) return 0;
  return isRes ? (match.resellerPrice || match.directPrice || 0) : (match.directPrice || match.resellerPrice || 0);
}

function updateOrderGrandTotal() {
  const rows = document.querySelectorAll('#orderItemsList .order-item-row');
  let grandTotal = 0;

  rows.forEach((row, idx) => {
    const qty = Math.max(1, Number(row.querySelector('.item-qty')?.value) || 1);
    const price = Math.max(0, Number(row.querySelector('.item-price')?.value) || 0);
    const sub = qty * price;
    grandTotal += sub;

    const subEl = row.querySelector('.item-subtotal');
    if (subEl) subEl.textContent = formatIDR(sub);

    const removeBtn = row.querySelector('.btn-remove-item');
    if (removeBtn) {
      removeBtn.disabled = rows.length <= 1;
      removeBtn.setAttribute('aria-label', `Remove line item ${idx + 1}`);
    }
  });

  const totalEl = document.getElementById('orderGrandTotal');
  if (totalEl) totalEl.textContent = formatIDR(grandTotal);
}

function createOrderItemRow(defaultVariant = '') {
  const list = document.getElementById('orderItemsList');
  if (!list) return;

  const variants = getUniqueVariants();
  const rowIndex = list.querySelectorAll('.order-item-row').length + 1;
  const uid = `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const selectedVar = defaultVariant || variants[0] || '';
  const suggested = getSuggestedPrice(selectedVar);

  const row = document.createElement('div');
  row.className = 'order-item-row';
  row.dataset.manualPrice = 'false';

  const variantOptions = variants.length
    ? variants.map(v => `<option value="${esc(v)}"${v === selectedVar ? ' selected' : ''}>${esc(v)}</option>`).join('')
    : '<option value="Roti Sisir">Roti Sisir</option>';

  row.innerHTML = `
    <div class="field-group">
      <label for="${uid}-variant" class="field-label">Item Variant #${rowIndex}</label>
      <select id="${uid}-variant" class="input-control item-variant">${variantOptions}</select>
    </div>
    <div class="field-group">
      <label for="${uid}-qty" class="field-label">Qty</label>
      <input id="${uid}-qty" type="number" min="1" value="1" required class="input-control text-right item-qty" />
    </div>
    <div class="field-group">
      <label for="${uid}-price" class="field-label">Unit Price (Rp)</label>
      <input id="${uid}-price" type="number" min="0" step="500" value="${suggested}" required class="input-control text-right item-price" />
    </div>
    <div>
      <button type="button" class="btn btn-danger-soft btn-icon btn-remove-item" aria-label="Remove line item ${rowIndex}" title="Remove item">
        <i data-lucide="trash-2" width="16" height="16" aria-hidden="true"></i>
      </button>
    </div>
    <div class="order-item-subtotal-row">
      <span>Line Subtotal</span>
      <strong class="tabular-nums item-subtotal">${formatIDR(suggested)}</strong>
    </div>`;

  const variantEl = row.querySelector('.item-variant');
  const qtyEl = row.querySelector('.item-qty');
  const priceEl = row.querySelector('.item-price');
  const removeBtn = row.querySelector('.btn-remove-item');

  variantEl.addEventListener('change', () => {
    row.dataset.manualPrice = 'false';
    priceEl.value = getSuggestedPrice(variantEl.value);
    updateOrderGrandTotal();
  });

  qtyEl.addEventListener('input', updateOrderGrandTotal);

  priceEl.addEventListener('input', () => {
    row.dataset.manualPrice = 'true';
    updateOrderGrandTotal();
  });

  removeBtn.addEventListener('click', () => {
    if (list.querySelectorAll('.order-item-row').length <= 1) return;
    row.remove();
    renumberOrderItemRows();
    updateOrderGrandTotal();
  });

  list.appendChild(row);
  renumberOrderItemRows();
  updateOrderGrandTotal();
  refreshIcons();
}

function renumberOrderItemRows() {
  const rows = document.querySelectorAll('#orderItemsList .order-item-row');
  rows.forEach((row, idx) => {
    const label = row.querySelector('label[for$="-variant"]');
    if (label) label.textContent = `Item Variant #${idx + 1}`;
  });
}

function refreshAllOrderItemPrices() {
  document.querySelectorAll('#orderItemsList .order-item-row').forEach(row => {
    if (row.dataset.manualPrice === 'true') return;
    const variant = row.querySelector('.item-variant')?.value || '';
    const priceEl = row.querySelector('.item-price');
    if (priceEl) priceEl.value = getSuggestedPrice(variant);
  });
  updateOrderGrandTotal();
}

function collectOrderItemsFromModal() {
  const orderDate = document.getElementById('ordDate').value;
  const deliveryDate = document.getElementById('ordDeliveryDate').value;
  const dt = new Date(orderDate + 'T00:00:00');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthStr = Number.isNaN(dt.getTime()) ? '' : months[dt.getMonth()];
  const yearNum = Number.isNaN(dt.getTime()) ? new Date().getFullYear() : dt.getFullYear();

  const customerName = document.getElementById('ordCustomer').value.trim();
  const customerType = document.getElementById('ordCustomerType').value;
  const channel = document.getElementById('ordChannel').value;
  const notes = document.getElementById('ordNotes').value.trim();

  const rows = Array.from(document.querySelectorAll('#orderItemsList .order-item-row'));
  return rows.map(row => {
    const variant = row.querySelector('.item-variant')?.value || '';
    const match = getSuggestedItemMatch(variant) || {};
    const qty = Math.max(1, Number(row.querySelector('.item-qty')?.value) || 1);
    const price = Math.max(0, Number(row.querySelector('.item-price')?.value) || 0);
    return {
      orderDate,
      deliveryDate,
      month: monthStr,
      year: yearNum,
      customerName,
      customerType,
      channel,
      productLine: match.productLine || 'Roti Sisir Satuan',
      itemVariant: variant,
      category: match.category || '',
      qty,
      price,
      totalSales: qty * price,
      notes
    };
  });
}

async function copyWhatsAppOrderSummary() {
  const items = collectOrderItemsFromModal();
  if (!items.length) return;
  const first = items[0];
  const grandTotal = items.reduce((sum, it) => sum + it.totalSales, 0);

  const lines = [
    '*Dizz Baked Goods — Order Summary*',
    `Customer: ${first.customerName || '-'} (${first.customerType})`,
    `Channel: ${first.channel || '-'}`,
    `Order Date: ${first.orderDate || '-'}`,
    `Delivery Date: ${first.deliveryDate || '-'}`,
    '',
    '*Items:*',
    ...items.map(it => `• ${it.qty}x ${it.itemVariant} @ ${formatIDR(it.price)} = ${formatIDR(it.totalSales)}`),
    '',
    `*Total: ${formatIDR(grandTotal)}*`
  ];
  if (first.notes) lines.push(`Notes: ${first.notes}`);

  const text = lines.join('\n');
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast('WhatsApp order summary copied!');
  } catch {
    toast('Could not copy to clipboard automatically.', 'error');
  }
}

function openOrderModal() {
  state.lastFocusedBeforeModal = document.activeElement;
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById('ordDate').value = today;
  document.getElementById('ordDeliveryDate').value = today;
  document.getElementById('ordCustomer').value = '';
  document.getElementById('ordNotes').value = '';

  const channels = [...new Set(state.masterData.map(m => m.channel).filter(Boolean))].sort();
  const chSelect = document.getElementById('ordChannel');
  chSelect.innerHTML = channels.length
    ? channels.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')
    : '<option value="Direct">Direct</option>';

  const list = document.getElementById('orderItemsList');
  list.innerHTML = '';
  createOrderItemRow();

  const modal = document.getElementById('modalNewOrder');
  modal.hidden = false;
  refreshIcons();
  document.getElementById('ordCustomer').focus();
}

function closeOrderModal() {
  const modal = document.getElementById('modalNewOrder');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  if (state.lastFocusedBeforeModal && typeof state.lastFocusedBeforeModal.focus === 'function') {
    state.lastFocusedBeforeModal.focus();
  } else {
    document.getElementById('btnNewOrder')?.focus();
  }
}

function setupPasswordToggle(buttonId, inputId, labelText) {
  const btn = document.getElementById(buttonId);
  const input = document.getElementById(inputId);
  if (!btn || !input) return;

  btn.addEventListener('click', () => {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    btn.setAttribute('aria-pressed', reveal ? 'true' : 'false');
    btn.setAttribute('aria-label', reveal ? `Hide ${labelText}` : `Show ${labelText}`);
    btn.innerHTML = `<i data-lucide="${reveal ? 'eye-off' : 'eye'}" width="16" height="16" aria-hidden="true"></i>`;
    refreshIcons();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  refreshIcons();

  const cfg = window.DIZZ_CONFIG || {};
  const cfgUrl = (cfg.APPS_SCRIPT_URL || '').trim();
  const sheetEditUrl = (cfg.SHEET_EDIT_URL || '').trim();

  const openSheetLink = document.getElementById('btnOpenSheet');
  if (openSheetLink && sheetEditUrl) {
    openSheetLink.href = sheetEditUrl;
  }

  const endpointBadge = document.getElementById('endpointStatusBadge');
  const endpointText = document.getElementById('endpointStatusText');
  const apiDetails = document.getElementById('apiUrlDetails');
  const apiHint = document.getElementById('apiUrlSummaryHint');
  const loginApiInput = document.getElementById('loginApiUrl');

  if (cfgUrl) {
    if (loginApiInput) loginApiInput.value = cfgUrl;
    if (apiDetails) apiDetails.open = false;
    if (apiHint) apiHint.textContent = 'Preconfigured';
    if (endpointBadge) endpointBadge.classList.remove('is-missing');
    if (endpointText) endpointText.textContent = 'Google Apps Script Endpoint Ready';
  } else {
    if (apiDetails) apiDetails.open = true;
    if (apiHint) apiHint.textContent = 'URL required';
    if (endpointBadge) endpointBadge.classList.add('is-missing');
    if (endpointText) endpointText.textContent = 'Enter Apps Script Web App URL below';
  }

  setupPasswordToggle('btnToggleLoginPass', 'loginPasscode', 'passcode');
  setupPasswordToggle('btnToggleVaultPass', 'vaultOwnerPass', 'owner passcode');

  // Login Form
  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = document.getElementById('loginError');
    const btn = document.getElementById('btnLoginSubmit');
    const btnLabel = document.getElementById('btnLoginLabel');
    errEl.textContent = '';

    state.apiUrl = (loginApiInput?.value || '').trim();
    state.passcode = (document.getElementById('loginPasscode')?.value || '').trim();

    if (!state.apiUrl) {
      errEl.textContent = 'Please enter a valid Google Apps Script Web App URL.';
      if (apiDetails) apiDetails.open = true;
      loginApiInput?.focus();
      return;
    }
    if (!state.passcode) {
      errEl.textContent = 'Please enter your team or owner passcode.';
      document.getElementById('loginPasscode')?.focus();
      return;
    }

    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    if (btnLabel) btnLabel.textContent = 'Connecting & Syncing...';

    try {
      await fetchOpsData();
      document.getElementById('authGate').hidden = true;
      document.getElementById('appShell').hidden = false;
      switchTab('overview');
      toast('Connected to live Google Sheet!');
      document.getElementById('mainContent')?.focus();
    } catch (err) {
      errEl.textContent = err.message || 'Could not sign in. Please verify your passcode.';
    } finally {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      if (btnLabel) btnLabel.textContent = 'Sign In & Sync Live Sheet';
    }
  });

  // Logout
  document.getElementById('btnLogout').addEventListener('click', () => {
    state.passcode = '';
    state.role = 'staff';
    state.vault = null;
    state.normalizedVault = null;
    state.vaultSubTab = 'recap';
    state.selectedVaultMonth = null;
    state.dailyOrders = [];
    state.masterData = [];
    state.directOrders = [];
    document.getElementById('loginPasscode').value = '';
    document.getElementById('loginError').textContent = '';
    document.getElementById('appShell').hidden = true;
    document.getElementById('authGate').hidden = false;
    document.getElementById('loginPasscode').focus();
  });

  // Manual Sync
  document.getElementById('btnSyncSheet').addEventListener('click', async () => {
    try {
      await fetchOpsData();
      toast('Synced live Google Sheet!');
    } catch (err) {
      toast(err.message || 'Sync failed.', 'error');
    }
  });

  // Primary Tab navigation + WAI-ARIA arrow key support
  const tabButtons = Array.from(document.querySelectorAll('.primary-nav [role="tab"]'));
  tabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    btn.addEventListener('keydown', e => {
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabButtons.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabButtons.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        switchTab(tabButtons[nextIdx].dataset.tab, true);
      }
    });
  });

  // Owner Vault Sub-Tab navigation + WAI-ARIA arrow key support
  const vaultSubTabButtons = Array.from(document.querySelectorAll('.vault-subtab-group [role="tab"]'));
  vaultSubTabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchVaultSubTab(btn.dataset.vaultSubtab));
    btn.addEventListener('keydown', e => {
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % vaultSubTabButtons.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + vaultSubTabButtons.length) % vaultSubTabButtons.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = vaultSubTabButtons.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        switchVaultSubTab(vaultSubTabButtons[nextIdx].dataset.vaultSubtab, true);
      }
    });
  });

  // Orders filters & pagination
  const resetOrdersAndRender = () => {
    state.ordersPage = 1;
    renderOrders();
  };
  document.getElementById('orderSearch').addEventListener('input', resetOrdersAndRender);
  document.getElementById('filterChannel').addEventListener('change', resetOrdersAndRender);
  document.getElementById('filterCustomerType').addEventListener('change', resetOrdersAndRender);
  document.getElementById('filterAlert').addEventListener('change', resetOrdersAndRender);

  document.getElementById('btnOrdersPrev').addEventListener('click', () => {
    if (state.ordersPage > 1) {
      state.ordersPage--;
      renderOrders();
    }
  });
  document.getElementById('btnOrdersNext').addEventListener('click', () => {
    state.ordersPage++;
    renderOrders();
  });

  document.getElementById('btnViewAlertsQuick').addEventListener('click', () => {
    document.getElementById('filterAlert').value = 'critical';
    state.ordersPage = 1;
    renderOrders();
    switchTab('orders');
  });

  // Direct Invoices filters
  document.getElementById('directSearch').addEventListener('input', renderDirect);
  document.getElementById('filterDirectStatus').addEventListener('change', renderDirect);

  // Catalog filters
  document.getElementById('catalogSearch').addEventListener('input', renderCatalog);
  document.getElementById('filterCatalogChannel').addEventListener('change', renderCatalog);

  // Owner Vault unlock & lock
  document.getElementById('vaultUnlockForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = document.getElementById('vaultError');
    const submitBtn = document.getElementById('btnVaultSubmit');
    errEl.textContent = '';
    const pass = document.getElementById('vaultOwnerPass').value.trim();
    submitBtn.disabled = true;
    try {
      await fetchOwnerVault(pass);
      document.getElementById('vaultOwnerPass').value = '';
      toast('Owner Vault unlocked.');
    } catch (err) {
      errEl.textContent = err.message || 'Invalid Owner Passcode.';
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById('btnVaultQuickUnlock').addEventListener('click', async () => {
    const errEl = document.getElementById('vaultError');
    errEl.textContent = '';
    try {
      await fetchOwnerVault(state.passcode);
      toast('Owner Vault unlocked.');
    } catch (err) {
      errEl.textContent = err.message || 'Could not unlock Owner Vault.';
    }
  });

  document.getElementById('btnLockVault').addEventListener('click', () => {
    state.vault = null;
    state.normalizedVault = null;
    state.vaultSubTab = 'recap';
    state.selectedVaultMonth = null;
    renderVault();
    refreshIcons();
    toast('Owner Vault locked.');
  });

  // Multi-line Order Modal
  document.getElementById('btnNewOrder').addEventListener('click', openOrderModal);
  document.getElementById('btnCloseOrderModal').addEventListener('click', closeOrderModal);
  document.getElementById('btnCancelOrder').addEventListener('click', closeOrderModal);
  document.getElementById('btnAddOrderItem').addEventListener('click', () => createOrderItemRow());
  document.getElementById('btnCopyWhatsApp').addEventListener('click', copyWhatsAppOrderSummary);
  document.getElementById('ordCustomerType').addEventListener('change', refreshAllOrderItemPrices);
  document.getElementById('ordChannel').addEventListener('change', refreshAllOrderItemPrices);

  const modalEl = document.getElementById('modalNewOrder');
  modalEl.addEventListener('click', e => {
    if (e.target === modalEl) closeOrderModal();
  });

  document.addEventListener('keydown', e => {
    if (modalEl.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeOrderModal();
      return;
    }
    if (e.key === 'Tab') {
      const focusable = Array.from(
        modalEl.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')
      ).filter(el => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  document.getElementById('newOrderForm').addEventListener('submit', async e => {
    e.preventDefault();
    const items = collectOrderItemsFromModal();
    if (!items.length) {
      toast('Please add at least one order item.', 'error');
      return;
    }

    const submitBtn = document.getElementById('btnSubmitOrder');
    submitBtn.disabled = true;

    try {
      const res = await fetch(state.apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ passcode: state.passcode, items })
      });

      let parsed = null;
      try {
        parsed = await res.json();
      } catch {
        parsed = null;
      }

      if (parsed && parsed.ok === false) {
        throw new Error(parsed.error || 'Server rejected order submission.');
      }

      closeOrderModal();
      const count = parsed && parsed.added ? parsed.added : items.length;
      toast(`Submitted ${count} order line(s) to Daily Orders! Syncing...`);
      setTimeout(() => fetchOpsData().catch(() => {}), 1400);
    } catch (err) {
      toast(err.message || 'Failed to submit order.', 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });
});
