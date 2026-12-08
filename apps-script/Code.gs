/**
 * Dizz Baked Goods — Secure & Formula-Safe Google Apps Script Bridge
 *
 * SETUP:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this entire file into Code.gs and Save.
 * 3. Go to Project Settings (gear icon) -> Script Properties -> Add:
 *      - STAFF_PASSCODE : <choose a strong passcode for staff/resellers>
 *      - OWNER_PASSCODE : <choose a separate strong passcode for owner vault>
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me (so it can read your RESTRICTED sheet)
 *      - Who has access: Anyone (requests are gated by your passcodes below)
 * 5. Copy the Web App URL into js/config.js (APPS_SCRIPT_URL).
 *
 * SAFETY GUARANTEES:
 * - Never modifies or overwrites any existing formula on the sheet.
 * - Ignores the 'Reseller ' tab completely.
 * - Ignores Daily Orders rows where Customer Type is blank or '-' (with/without quotes).
 * - Never returns Revenue Recap or Business Projection unless OWNER_PASSCODE matches.
 */

function getPasscodes_() {
  var props = PropertiesService.getScriptProperties();
  return {
    staff: (props.getProperty('STAFF_PASSCODE') || '').trim(),
    owner: (props.getProperty('OWNER_PASSCODE') || '').trim()
  };
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function fmtDate_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(v);
}

function isIgnoredCustomerType_(val) {
  if (val === null || val === undefined) return true;
  var cleaned = String(val).trim().replace(/^['"]+|['"]+$/g, '').trim();
  return cleaned === '' || cleaned === '-';
}

function readDailyOrders_(ss) {
  var sheet = ss.getSheetByName('Daily Orders');
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, 15).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[4] && !r[9]) continue; // skip blank template rows
    if (isIgnoredCustomerType_(r[5])) continue; // ignore '-' or blank Customer Type
    out.push({
      row: i + 2,
      orderDate: fmtDate_(r[0]),
      deliveryDate: fmtDate_(r[1]),
      month: r[2] ? String(r[2]) : '',
      year: r[3] ? String(r[3]) : '',
      customerName: r[4] ? String(r[4]) : '',
      customerType: r[5] ? String(r[5]) : '',
      channel: r[6] ? String(r[6]) : '',
      productLine: r[7] ? String(r[7]) : '',
      sku: r[8] !== null && r[8] !== undefined ? String(r[8]) : '',
      itemVariant: r[9] ? String(r[9]) : '',
      category: r[10] ? String(r[10]) : '',
      qty: r[11] === '' ? null : r[11],
      price: r[12] === '' ? null : r[12],
      totalSales: r[13] === '' ? null : r[13],
      notes: r[14] ? String(r[14]) : ''
    });
  }
  return out;
}

function readMasterData_(ss) {
  var sheet = ss.getSheetByName('Master Data');
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[1] && !r[4]) continue;
    out.push({
      channel: String(r[0] || ''),
      sku: String(r[1] || ''),
      productLine: String(r[2] || ''),
      category: String(r[3] || ''),
      itemVariant: String(r[4] || ''),
      directPrice: typeof r[5] === 'number' ? r[5] : Number(r[5]) || 0,
      resellerPrice: typeof r[6] === 'number' ? r[6] : Number(r[6]) || 0,
      notes: String(r[7] || '')
    });
  }
  return out;
}

function readDirectOrders_(ss) {
  var sheet = ss.getSheetByName('Direct Order');
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, 17).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[2]) continue;
    out.push({
      row: i + 2,
      invoiceDate: fmtDate_(r[0]),
      dueDate: fmtDate_(r[1]),
      number: String(r[2] || ''),
      status: String(r[3] || ''),
      sendStatus: String(r[4] || ''),
      partnerName: String(r[5] || ''),
      currency: String(r[6] || 'Rp'),
      grandTotalRaw: String(r[7] || ''),
      productName: String(r[8] || ''),
      productDesc: String(r[9] || ''),
      quantity: r[10],
      discount: r[11],
      amountRaw: r[14]
    });
  }
  return out;
}

function readOwnerVault_(ss) {
  // Revenue Recap
  var revSheet = ss.getSheetByName('Revenue Recap');
  var revRows = [];
  var revMeta = {};
  var monthlyBreakdowns = {};
  if (revSheet) {
    var rowCount = Math.min(34, revSheet.getLastRow());
    var v = rowCount > 0 ? revSheet.getRange(1, 1, rowCount, 17).getValues() : [];
    var headerRow = v[1] || [];
    var hasNov = /^nov/i.test(String(headerRow[9] || '').trim());
    var hasDec = hasNov && /^dec/i.test(String(headerRow[10] || '').trim());
    var offset = (hasNov ? 1 : 0) + (hasDec ? 1 : 0);
    var inv1Col = 12 + offset;
    var inv2Col = 13 + offset;

    var prorateLabel = '';
    var prorateRate = '';
    var prorateEffective = '';
    var prorateDays = '';
    var prorateProfit = null;
    for (var pr = 12; pr < v.length; pr++) {
      var cellVal = v[pr] ? v[pr][inv2Col] : '';
      var cellStr = String(cellVal === null || cellVal === undefined ? '' : cellVal).trim();
      if (!cellStr) continue;
      if (/^pro-?rate\s+investor/i.test(cellStr)) {
        prorateLabel = cellStr;
        prorateRate = v[pr + 1] ? String(v[pr + 1][inv2Col] || '').trim() : '';
        prorateEffective = v[pr + 2] ? String(v[pr + 2][inv2Col] || '').trim() : '';
        prorateDays = v[pr + 3] ? String(v[pr + 3][inv2Col] || '').trim() : '';
        prorateProfit = v[pr + 5] ? v[pr + 5][inv2Col] : null;
        break;
      }
    }

    var netMarginVal = null;
    if (v[14] && v[14][10 + offset] !== '' && v[14][10 + offset] !== null) {
      netMarginVal = v[14][10 + offset];
    } else if (v[11] && v[11][10] !== '' && v[11][10] !== null) {
      netMarginVal = v[11][10];
    }

    revMeta = {
      investor1Name: String((v[0] && v[0][inv1Col]) || 'Investor 1').trim(),
      investor2Name: String((v[0] && v[0][inv2Col]) || 'Investor 2').trim(),
      netMarginRatio: netMarginVal,
      prorateLabel: prorateLabel,
      prorateRate: prorateRate,
      prorateEffective: prorateEffective,
      prorateDays: prorateDays,
      prorateProfit: prorateProfit
    };

    for (var r = 2; r <= 15 && r < v.length; r++) {
      if (!v[r][1]) continue;
      var rowType = String(v[r][1]).trim();
      revRows.push({
        type: rowType,
        apr: v[r][2], may: v[r][3], jun: v[r][4], jul: v[r][5],
        aug: v[r][6], sep: v[r][7], oct: v[r][8],
        nov: hasNov ? v[r][9] : '',
        dec: hasDec ? v[r][10] : '',
        octCost: v[r][9 + offset],
        netProfit: v[r][10 + offset],
        owner70: v[r][11 + offset],
        investor1_15: v[r][12 + offset],
        investor2_15: v[r][13 + offset]
      });
      if (rowType.toUpperCase() === 'TOTAL') break;
    }

    // Parse explicit secondary breakdown tables (e.g., November 2026 Cost & Net Profit Breakdown)
    for (var br = 15; br < v.length; br++) {
      if (String(v[br][6] || '').trim().toLowerCase() === 'type of customer') {
        var bMonthKey = String(v[br][7] || '').trim().toLowerCase().slice(0, 3);
        if (bMonthKey) {
          var bRows = [];
          for (var j = br + 1; j < v.length; j++) {
            var bType = String(v[j][6] || '').trim();
            if (!bType) break;
            bRows.push({
              type: bType,
              revenue: v[j][7],
              cost: v[j][8],
              netProfit: v[j][9],
              owner70: v[j][10],
              investor1_15: v[j][11],
              investor2_15: v[j][12]
            });
            if (bType.toUpperCase() === 'TOTAL') break;
          }
          if (bRows.length) monthlyBreakdowns[bMonthKey] = bRows;
        }
      }
    }
  }

  // Business Projection
  var bpSheet = ss.getSheetByName('Business Projection');
  var projections = { modalAwal: 35000000, years: [] };
  if (bpSheet) {
    var bp = bpSheet.getRange(1, 1, Math.min(34, bpSheet.getLastRow()), 16).getValues();
    projections.modalAwal = bp[1] ? bp[1][2] : 35000000;
    function extractYear(hdrIdx, label) {
      if (!bp[hdrIdx]) return null;
      return {
        label: label,
        months: bp[hdrIdx].slice(1, 13).map(String),
        omzet: bp[hdrIdx + 1].slice(1, 14),
        cogs: bp[hdrIdx + 2].slice(1, 14),
        netProfit: bp[hdrIdx + 3].slice(1, 14),
        owner70: bp[hdrIdx + 5].slice(1, 14),
        investor1: bp[hdrIdx + 6].slice(1, 14),
        investor2: bp[hdrIdx + 7].slice(1, 14)
      };
    }
    [extractYear(4, 'Year 1'), extractYear(14, 'Year 2'), extractYear(24, 'Year 3 (6 Mo)')].forEach(function(y) {
      if (y) projections.years.push(y);
    });
  }

  return {
    schemaVersion: 2,
    revenueRecap: revRows,
    revenueMeta: revMeta,
    monthlyBreakdowns: monthlyBreakdowns,
    projections: projections
  };
}

function doGet(e) {
  var codes = getPasscodes_();
  if (!codes.staff || !codes.owner) {
    return jsonOut_({ ok: false, error: 'Server passcodes not configured in Script Properties.' });
  }
  var pass = (e && e.parameter && e.parameter.passcode ? String(e.parameter.passcode) : '').trim();
  var scope = (e && e.parameter && e.parameter.scope ? String(e.parameter.scope) : 'ops').trim();

  var isOwner = (pass === codes.owner);
  var isStaff = (pass === codes.staff) || isOwner;

  if (!isStaff) {
    return jsonOut_({ ok: false, error: 'Invalid passcode.' });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (scope === 'vault') {
    if (!isOwner) {
      return jsonOut_({ ok: false, error: 'Owner passcode required for Investor Vault.' });
    }
    var vault = readOwnerVault_(ss);
    return jsonOut_({ ok: true, role: 'owner', vault: vault, syncedAt: new Date().toISOString() });
  }

  return jsonOut_({
    ok: true,
    role: isOwner ? 'owner' : 'staff',
    syncedAt: new Date().toISOString(),
    dailyOrders: readDailyOrders_(ss),
    masterData: readMasterData_(ss),
    directOrders: readDirectOrders_(ss)
  });
}

function doPost(e) {
  var codes = getPasscodes_();
  if (!codes.staff || !codes.owner) {
    return jsonOut_({ ok: false, error: 'Server passcodes not configured in Script Properties.' });
  }

  var payload = JSON.parse(e.postData.contents || '{}');
  var pass = String(payload.passcode || '').trim();
  if (pass !== codes.staff && pass !== codes.owner) {
    return jsonOut_({ ok: false, error: 'Unauthorized order submission.' });
  }

  var rows = payload.items || [];
  if (!rows.length) {
    return jsonOut_({ ok: false, error: 'No order items provided.' });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Daily Orders');
  var lastRow = sheet.getLastRow();
  var existing = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 15).getValues() : [];

  // Find first truly empty row (where Order Date, Customer, Variant are blank)
  var targetRow = lastRow + 1;
  for (var i = 0; i < existing.length; i++) {
    if (!existing[i][0] && !existing[i][4] && !existing[i][9]) {
      targetRow = i + 2;
      break;
    }
  }

  rows.forEach(function(item) {
    var values = [
      item.orderDate, item.deliveryDate, item.month, Number(item.year),
      item.customerName, item.customerType, item.channel, item.productLine,
      '', // Never overwrite SKU cell so sheet formula evaluates if present
      item.itemVariant, item.category, Number(item.qty),
      Number(item.price), Number(item.totalSales), item.notes || ''
    ];
    // Strict formula protection: skip any cell that already has a formula
    var rowRange = sheet.getRange(targetRow, 1, 1, 15);
    var existingFormulas = rowRange.getFormulas()[0];
    for (var c = 0; c < 15; c++) {
      if (!existingFormulas[c] && values[c] !== '') {
        sheet.getRange(targetRow, c + 1).setValue(values[c]);
      }
    }
    targetRow++;
  });

  return jsonOut_({ ok: true, added: rows.length });
}
