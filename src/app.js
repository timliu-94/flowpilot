import { setupTransactions, renderTransactions, openTransactionDetail, openTransactionForm, reloadTransactions } from './transactions.js';
import * as repo from './data/repo.js';
import { DEFAULT_COMPANY_NAME } from './data/seed.js';
import { currentAccount, setupSignIn, signOut } from './auth.js';
import { localDateKey } from './data/local-date.js';

    // Screen Switcher Logic
    let activeScreen = 'login';
    let account = null;
    let transactionReturnScreen = 'bills';

    function switchScreen(screenId, billId, transactionId) {
      if (!account && screenId !== 'login') return;
      if (screenId === 'add') transactionReturnScreen = transactionId ? 'transaction-detail' : billId ? 'detail' : 'bills';
      const enteringHome = screenId === 'home' && activeScreen !== 'home';
      activeScreen = screenId;
      // Hide all pages
      document.querySelectorAll('.app-page').forEach(page => {
        page.classList.add('hidden');
      });

      // Show requested page
      const targetPage = document.getElementById(`page-${screenId}`);
      if (targetPage) {
        targetPage.classList.remove('hidden');
      }

      // Hide or show bottom tab bar depending on page (e.g. hidden on login)
      const tabBar = document.getElementById('bottom-tab-bar');
      if (screenId === 'login') {
        tabBar.classList.add('hidden');
      } else {
        tabBar.classList.remove('hidden');
      }

      // Update Bottom Tab Bar Active state
      document.querySelectorAll('.tab-item').forEach(tab => {
        tab.classList.remove('text-brand-600');
        tab.classList.add('text-slate-400');
        tab.removeAttribute('aria-current');
      });
      
      const tabMap = {
        'home': 'tab-home',
        'bills': 'tab-bills',
        'detail': 'tab-bills',
        'bill-form': 'tab-bills',
        'add': 'tab-bills',
        'transaction-detail': 'tab-bills',
        'contacts': 'tab-contacts',
        'accounts': 'tab-accounts'
      };

      if (screenId === 'detail') renderBillDetail();
      if (screenId === 'bills') renderBillList();
      if (screenId === 'add') openTransactionForm(billId, transactionId);
      if (screenId === 'reminders') { renderCalendar(); renderReminderList(); }
      if (enteringHome) {
        const defaultFilter = document.querySelector(`#home-time-filters [data-range="${defaultHomeRange}"]`);
        applyHomeRangePreset(defaultFilter);
      } else if (screenId === 'home') {
        refreshHomeDashboard();
      }

      const activeTabId = tabMap[screenId];
      if (activeTabId) {
        const activeTab = document.getElementById(activeTabId);
        if (activeTab) {
          activeTab.classList.add('text-brand-600');
          activeTab.classList.remove('text-slate-400');
          activeTab.setAttribute('aria-current', 'page');
        }
      }
    }

    // Helper function to show interactive toast notifications
    function showToast(msg) {
      const toast = document.getElementById('toast');
      const toastMsg = document.getElementById('toast-message');
      toastMsg.textContent = msg;
      toast.classList.remove('opacity-0', 'pointer-events-none');
      
      setTimeout(() => {
        toast.classList.add('opacity-0', 'pointer-events-none');
      }, 2500);
    }

    const companyNameKey = () => `flowpilot-company-name:${account.databaseName}`;
    function companyName() {
      return localStorage.getItem(companyNameKey()) ?? (account.demo ? DEFAULT_COMPANY_NAME : '');
    }
    function loadCompanyName() {
      const name = companyName();
      document.getElementById('current-company').textContent = name || 'Workspace';
      document.getElementById('company-name-input').value = name;
    }
    function saveCompanyName() {
      const name = document.getElementById('company-name-input').value.trim();
      if (!name) { showToast('Enter a company name.'); return; }
      localStorage.setItem(companyNameKey(), name);
      loadCompanyName();
      showToast('Company name saved.');
    }

    function selectChip(button, group) {
      group.querySelectorAll('button').forEach(item => item.classList.remove('is-selected'));
      button.classList.add('is-selected');
    }

    const homeMetricDatasets = Object.fromEntries(Object.entries({
      income: 'Income', expense: 'Expenses', receivable: 'Receivables', payable: 'Payables',
    }).map(([metric, caption]) => [metric, { total: '0', caption, categories: [], labels: [] }]));
    const homeCategoryColors = ['#2563eb', '#f59e0b', '#10b981', '#8b5cf6'];
    const homeCounterpartyColors = ['#2563eb', '#f59e0b', '#10b981'];
    const homeTrendModes = { category: 'dimension', counterparty: 'dimension' };
    const homeTrendSelections = { category: null, counterparty: null };
    const defaultHomeRange = '7d';
    let selectedTimeRange = defaultHomeRange;
    let dashboardCurrency = 'CNY';
    let dashboardByCurrency = {};
    let dashboardRequest = 0;

    function renderDashboardCurrency() {
      const d = dashboardByCurrency[dashboardCurrency];
      if (!d) return;
      const make = (metric, caption, categories, labels, trend, categoryTrend, labelTrend) => ({
        total: d[metric].toLocaleString('en-US'), caption,
        categories: d[categories], labels: d[labels], trend: d[trend],
        categoryTrend: d[categoryTrend], labelTrend: d[labelTrend],
      });
      Object.assign(homeMetricDatasets, {
        income: make('income', 'Income', 'incomeCategories', 'incomeLabels', 'incomeTrend', 'incomeCategoryTrend', 'incomeLabelTrend'),
        expense: make('expense', 'Expenses', 'expenseCategories', 'expenseLabels', 'expenseTrend', 'expenseCategoryTrend', 'expenseLabelTrend'),
        receivable: make('receivable', 'Receivables', 'receivableCategories', 'receivableLabels', 'incomeTrend', 'incomeCategoryTrend', 'incomeLabelTrend'),
        payable: make('payable', 'Payables', 'payableCategories', 'payableLabels', 'expenseTrend', 'expenseCategoryTrend', 'expenseLabelTrend'),
      });
      const metric = document.querySelector('.metric-card.is-active')?.dataset.metric || 'income';
      updateMetricCharts(metric);
      updateTrendChart(metric, selectedTimeRange);
    }

    async function refreshHomeDashboard() {
      const request = ++dashboardRequest;
      const start = document.getElementById('custom-start-date').value;
      const end = document.getElementById('custom-end-date').value;
      if (!start || !end || start > end) return;
      try {
        await repo.init();
        const { byCurrency } = await repo.getDashboard(start, end);
        if (request !== dashboardRequest) return;
        dashboardByCurrency = byCurrency;
        const select = document.getElementById('home-currency');
        if (!Object.hasOwn(byCurrency, dashboardCurrency)) dashboardCurrency = 'CNY';
        select.replaceChildren(...Object.keys(byCurrency).map(currency => new Option(currency, currency)));
        select.value = dashboardCurrency;
        renderDashboardCurrency();
      } catch (error) {
        console.warn('Could not load dashboard statistics', error);
      }
    }
    function getHomeTrendSeries(prefix, series) {
      if (homeTrendModes[prefix] === 'dimension' || !series.length) return series;
      const totals = series[0][2].map((_, index) => series.reduce((sum, [, , shape]) => sum + 100 - shape[index], 0));
      const rawTotals = series[0][3] ? series[0][3].map((_, index) => series.reduce((sum, [, , , values]) => sum + Number(values?.[index] || 0), 0)) : totals;
      const min = Math.min(...totals);
      const max = Math.max(...totals);
      const shape = totals.map(value => max === min ? 55 : 75 - (value - min) / (max - min) * 45);
      return [['Total', '#2563eb', shape, rawTotals]];
    }
    function buildHomeTrendPath(shape, pointCount) {
      return Array.from({ length: pointCount }, (_, index) => {
        const position = index / (pointCount - 1) * (shape.length - 1);
        const lower = Math.floor(position);
        const upper = Math.min(lower + 1, shape.length - 1);
        const x = index / (pointCount - 1) * 300;
        const y = shape[lower] + (shape[upper] - shape[lower]) * (position - lower);
        return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join(' ');
    }
    function renderHomeTrendChart(prefix, series, dates, singleDay, range) {
      document.querySelectorAll(`[data-chart="${prefix}"]`).forEach(button => {
        const active = button.dataset.trendMode === homeTrendModes[prefix];
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      const chart = document.getElementById(`${prefix}-trend-chart`);
      if (chart) {
        const grid = [20, 50, 80].map(y => `<line x1="0" y1="${y}" x2="300" y2="${y}" stroke="#f1f5f9" stroke-width="1" />`).join('');
        const occupied = [];
        const labels = [];
        const overlaps = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
        const formatValue = value => `${(Number(value || 0) / 1000).toFixed(1)}k`;
        const placeLabel = (x, y, text, color) => {
          const width = Math.max(16, text.length * 4.2 + 4);
          for (const offset of [-7, 8, -16, 17]) {
            const top = Math.max(1, Math.min(91, y + offset - 7));
            const box = { x: Math.max(0, Math.min(300 - width, x - width / 2)), y: top, width, height: 8 };
            if (occupied.every(item => !overlaps(box, item))) {
              occupied.push(box);
              labels.push(`<text x="${(box.x + box.width / 2).toFixed(1)}" y="${(top + 6.5).toFixed(1)}" text-anchor="middle" font-size="7" fill="${color}">${text}</text>`);
              return;
            }
          }
        };
        const content = series.map(([name, color, shape, values]) => {
          const pointCount = Math.max(1, dates.length);
          const points = shape.map((y, index) => ({ x: pointCount === 1 ? 150 : index / (pointCount - 1) * 300, y }));
          const trendName = escapeHtml(name);
          const circles = points.map(point => `<circle class="trend-series cursor-pointer" data-trend-name="${trendName}" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="2.2" fill="${color}"><title>${name}</title></circle>`).join('');
          if (values) points.forEach((point, index) => placeLabel(point.x, point.y, formatValue(values[index] || 0), color));
          const path = pointCount === 1 ? '' : `<path class="trend-series cursor-pointer" data-trend-name="${trendName}" d="${buildHomeTrendPath(shape, dates.length)}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><title>${name}</title></path>`;
          return path + circles;
        }).join('');
        chart.innerHTML = grid + content + labels.join('');
      }
      const legend = document.getElementById(`${prefix}-trend-legend`);
      if (legend) legend.innerHTML = series.map(([name, color]) => `<button type="button" data-trend-name="${escapeHtml(name)}" class="flex items-center text-slate-500 hover:text-brand-600"><span class="w-2 h-0.5 mr-1" style="background:${color}"></span>${escapeHtml(name)}</button>`).join('');
      const axis = document.getElementById(`${prefix}-trend-axis-labels`);
      if (axis) {
        const pad = value => String(value).padStart(2, '0');
        const labelCount = Math.min(7, dates.length);
        axis.classList.toggle('justify-center', singleDay);
        axis.classList.toggle('justify-between', !singleDay);
        axis.innerHTML = Array.from({ length: labelCount }, (_, index) => {
          const dateIndex = labelCount === 1 ? 0 : Math.round(index * (dates.length - 1) / (labelCount - 1));
          const date = dates[dateIndex];
          const dateLabel = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
          const shortDate = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
          const label = singleDay && range === 'today' ? 'Today' : shortDate;
          return `<span title="${dateLabel}">${label}</span>`;
        }).join('');
      }
    }
    function updateTrendChart(metric = 'income', range = selectedTimeRange) {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const defaultStart = new Date(today); defaultStart.setDate(today.getDate() - 6);
      const parseDate = (value, fallback) => {
        const date = new Date(`${value}T00:00:00`);
        return Number.isNaN(date.getTime()) ? fallback : date;
      };
      let start = parseDate(document.getElementById('custom-start-date')?.value, defaultStart);
      let end = parseDate(document.getElementById('custom-end-date')?.value, today);
      if (start > end) [start, end] = [end, start];
      const dayCount = Math.max(1, Math.round((end - start) / 86400000) + 1);
      const singleDay = dayCount === 1;
      const pointCount = singleDay ? 1 : dayCount;
      const dates = Array.from({ length: pointCount }, (_, index) => {
        if (singleDay) return new Date(start);
        return new Date(start.getTime() + Math.round((end - start) * index / (pointCount - 1)));
      });
      const data = homeMetricDatasets[metric] || homeMetricDatasets.income;
      const makeTrendSeries = (items, colors, byDimension, fallback) => {
        const dimensions = byDimension || {};
        const names = items.map(([name]) => name).filter(name => dimensions[name]);
        if (!names.length) return fallback;
        const max = Math.max(...names.flatMap(name => Object.values(dimensions[name]).map(Number)), 1);
        return names.map((name, index) => [name, colors[index % colors.length], dates.map(date => {
          const value = Number(dimensions[name][localDateKey(date)] || 0);
          return 90 - value / max * 70;
        }), dates.map(date => Number(dimensions[name][localDateKey(date)] || 0))]);
      };
      const limitDimensions = (items, dimensions, selected) => {
        const available = items.map(([name]) => name).filter(name => dimensions?.[name]);
        const names = Array.isArray(selected) ? selected.filter(name => available.includes(name)).slice(0, 5) : available.slice().sort((a, b) => Object.values(dimensions[b]).reduce((s, v) => s + Number(v), 0) - Object.values(dimensions[a]).reduce((s, v) => s + Number(v), 0)).slice(0, 5);
        const rest = Array.isArray(selected) ? [] : available.filter(name => !names.includes(name));
        const filtered = Object.fromEntries(names.map(name => [name, dimensions[name]]));
        if (rest.length) filtered['Other'] = Object.fromEntries([...new Set(rest.flatMap(name => Object.keys(dimensions[name])))].map(day => [day, rest.reduce((sum, name) => sum + Number(dimensions[name][day] || 0), 0)]));
        return [Object.keys(filtered).map(name => [name, 0]), filtered];
      };
      const trendValues = Object.entries(data.trend || {}).sort((a,b) => a[0].localeCompare(b[0])).map(([,v]) => Number(v) || 0);
      const trendShape = trendValues.length ? (() => { const max=Math.max(...trendValues, 1); return dates.map(date => 90 - (Number(data.trend[localDateKey(date)]) || 0) / max * 70); })() : null;
      const trendRawValues = trendShape ? dates.map(date => Number(data.trend[localDateKey(date)]) || 0) : null;
      const categoryFallback = trendShape ? [['Total', homeCategoryColors[0], trendShape, trendRawValues]] : [];
      const counterpartyFallback = trendShape ? [['Total', homeCounterpartyColors[0], trendShape, trendRawValues]] : [];
      const [categoryItems, categoryDimensions] = limitDimensions(data.categories, data.categoryTrend, homeTrendSelections.category);
      const categorySeries = makeTrendSeries(categoryItems, homeCategoryColors, categoryDimensions, categoryFallback);
      const [counterpartyItems, counterpartyDimensions] = limitDimensions(data.labels, data.labelTrend, homeTrendSelections.counterparty);
      const counterpartySeries = makeTrendSeries(counterpartyItems, homeCounterpartyColors, counterpartyDimensions, counterpartyFallback);
      renderHomeTrendChart('category', getHomeTrendSeries('category', categorySeries), dates, singleDay, range);
      renderHomeTrendChart('counterparty', getHomeTrendSeries('counterparty', counterpartySeries), dates, singleDay, range);
    }
    // Render the "Breakdown" object picker: tappable chips (home time-filter style)
    // that let the user choose which dimensions to plot. Selection applies at
    // once — up to 5 lines, dropping the oldest pick when that cap is exceeded.
    function renderTrendDimensionFilter(prefix) {
      const metric = document.querySelector('.metric-card.is-active')?.dataset.metric || 'income';
      const items = homeMetricDatasets[metric]?.[prefix === 'category' ? 'categories' : 'labels'] || [];
      const container = document.getElementById(`${prefix}-trend-filter-options`);
      if (!container) return;
      const selected = homeTrendSelections[prefix] ?? items.slice(0, 5).map(([name]) => name);
      const label = prefix === 'category' ? 'Category' : 'Contact';
      container.innerHTML = `<span class="shrink-0 text-[10px] text-slate-400">${label}</span>` + (items.length
        ? items.map(([name]) => {
            const active = selected.includes(name);
            return `<button type="button" data-value="${escapeHtml(name)}" aria-pressed="${active}" class="trend-dimension-chip time-filter rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-500 transition-colors hover:border-brand-300 hover:text-brand-600${active ? ' is-active' : ''}">${escapeHtml(name)}</button>`;
          }).join('')
        : '<span class="text-[10px] text-slate-300">No breakdown available</span>');
      container.querySelectorAll('.trend-dimension-chip').forEach(chip => chip.addEventListener('click', () => {
        const current = new Set(homeTrendSelections[prefix] ?? items.slice(0, 5).map(([name]) => name));
        if (current.has(chip.dataset.value)) current.delete(chip.dataset.value);
        else { current.add(chip.dataset.value); while (current.size > 5) current.delete(current.values().next().value); }
        homeTrendSelections[prefix] = [...current];
        updateTrendChart(metric, selectedTimeRange);
        renderTrendDimensionFilter(prefix);
      }));
    }
    const renderCategoryTrendFilter = () => renderTrendDimensionFilter('category');
    const renderCounterpartyTrendFilter = () => renderTrendDimensionFilter('counterparty');
    function renderHomeDonut(chartId, items, colors){const svg=document.getElementById(chartId); if(!svg)return; const total=items.reduce((sum,item)=>sum+(parseFloat(item[1])||0),0); let offset=0; const r=15.9; svg.innerHTML=`<circle cx="18" cy="18" r="${r}" pathLength="100" stroke="#f1f5f9" stroke-width="5" fill="none"></circle>`+(total?items.map(([name,value],i)=>{const pct=(parseFloat(value)||0)/total*100, gap=Math.min(1,pct/4), dash=Math.max(0,pct-gap), el=`<circle cx="18" cy="18" r="${r}" pathLength="100" stroke="${colors[i%colors.length]}" stroke-width="5" stroke-linecap="butt" fill="none" stroke-dasharray="${dash} ${100-dash}" stroke-dashoffset="${-offset}"></circle>`; offset+=pct; return el;}).join(''):'');}
    function updateMetricCharts(metric) {
      const data = homeMetricDatasets[metric] || homeMetricDatasets.income;
      const totalNum = parseFloat(String(data.total).replace(/,/g, '')) || 0;
      const currencyLabel = dashboardCurrency === 'CNY' ? '¥' : dashboardCurrency;
      const fmtAmount = pct => `${currencyLabel} ${(totalNum * (parseFloat(pct) || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
      document.getElementById('category-total').textContent = data.total;
      document.getElementById('category-caption').textContent = data.caption;
      document.querySelectorAll('.metric-card').forEach(card => { const amount = card.querySelector('span:nth-of-type(2)'); const value = homeMetricDatasets[card.dataset.metric]?.total; if (amount && value != null) amount.textContent = `${currencyLabel} ${value}`; });
      document.getElementById('category-legend').innerHTML = data.categories.map(([name,value],i) => `<div class="flex items-center gap-1"><span class="w-2 h-2 rounded-full shrink-0" style="background:${homeCategoryColors[i%homeCategoryColors.length]}"></span><span class="min-w-0 truncate text-slate-600">${name}</span><span class="ml-auto whitespace-nowrap font-medium text-slate-700 pl-1">${fmtAmount(value)} (${value})</span></div>`).join('');
      document.getElementById('counterparty-legend').innerHTML = data.labels.map(([name,value],i) => `<div class="flex items-center gap-1"><span class="w-2 h-2 rounded-full shrink-0" style="background:${homeCounterpartyColors[i%homeCounterpartyColors.length]}"></span><span class="min-w-0 truncate text-slate-600">${name}</span><span class="ml-auto whitespace-nowrap font-medium text-slate-700 pl-1">${fmtAmount(value)} (${value})</span></div>`).join('');
      renderHomeDonut('home-category-chart',data.categories.map(([name,value])=>[name,parseFloat(value)]),homeCategoryColors);
      renderHomeDonut('home-counterparty-chart',data.labels.map(([name,value])=>[name,parseFloat(value)]),homeCounterpartyColors);
      document.querySelectorAll('.metric-card').forEach(card => { const active = card.dataset.metric === metric; card.classList.toggle('is-active', active); card.setAttribute('aria-pressed', String(active)); });
    }
    function selectMetric(metric) { updateMetricCharts(metric); updateTrendChart(metric, selectedTimeRange); showToast('Metric updated'); }
    window.selectMetric = selectMetric;
    function setActiveHomeRange(active) {
      document.querySelectorAll('#home-time-filters .time-filter').forEach(filter => {
        const selected = filter === active;
        filter.classList.toggle('is-active', selected);
        filter.setAttribute('aria-selected', String(selected));
      });
    }

    function applyHomeRangePreset(filter) {
      const range = filter.dataset.range;
      const end = new Date();
      const start = new Date(end);
      if (range === '7d') start.setDate(end.getDate() - 6);
      if (range === 'month') start.setDate(1);
      if (range === '3m') start.setMonth(end.getMonth() - 3);
      if (range === '1y') start.setFullYear(end.getFullYear() - 1);
      document.getElementById('custom-start-date').value = localDateKey(start);
      document.getElementById('custom-end-date').value = localDateKey(end);
      const hint = document.getElementById('custom-date-hint');
      if (hint) {
        hint.textContent = '';
        hint.className = 'hidden';
      }
      document.getElementById('active-range-label').textContent = filter.textContent.trim();
      setActiveHomeRange(filter);
      selectedTimeRange = range;
      const activeMetric = document.querySelector('.metric-card.is-active')?.dataset.metric || 'income';
      updateTrendChart(activeMetric, selectedTimeRange);
      refreshHomeDashboard();
    }

    function setupTimeFilters() {
      const filters = document.querySelectorAll('#home-time-filters .time-filter');
      const startInput = document.getElementById('custom-start-date');
      const endInput = document.getElementById('custom-end-date');
      const hint = document.getElementById('custom-date-hint');
      const activeRangeLabel = document.getElementById('active-range-label');
      filters.forEach(filter => filter.addEventListener('click', () => {
        applyHomeRangePreset(filter);
        showToast(`Date range updated: ${filter.textContent.trim()}`);
      }));
      const onCustomChange = () => {
        if (!startInput.value || !endInput.value) return;
        if (startInput.value > endInput.value) {
          if (hint) { hint.textContent = 'The start date must be on or before the end date.'; hint.className = 'mt-1.5 truncate text-[10px] text-red-500'; } return;
        }
        setActiveHomeRange(null);
        selectedTimeRange = 'custom';
        const activeMetric = document.querySelector('.metric-card.is-active')?.dataset.metric || 'income'; updateTrendChart(activeMetric, selectedTimeRange); refreshHomeDashboard();
        if (activeRangeLabel) activeRangeLabel.textContent = 'Custom range';
        if (hint) { hint.textContent = ''; hint.className = 'hidden'; }
      };
      startInput.addEventListener('change', onCustomChange);
      endInput.addEventListener('change', onCustomChange);
    }
    function billDateFromToday(offset = 0) {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    let billDirectory = [];
    const billListState = { direction: 'receivable', status: 'all', category: 'all', counterparty: 'all', timeStart: '', timeEnd: '', sort: 'created-desc' };
    let selectedBillId = null;
    let editingBillId = null;
    let billFormDirection = 'receivable';
    let billFormAttachments = [];
    let billFormReminders = [];
    let detailReturnScreen = 'bills';

    function escapeHtml(value) {
      return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[char]);
    }
    function openHomeTrendFilter(category) {
      const activeMetric = document.querySelector('.metric-card.is-active')?.dataset.metric || 'income';
      billListState.direction = ['expense', 'payable'].includes(activeMetric) ? 'payable' : 'receivable';
      billListState.status = 'all';
      const search = document.getElementById('bill-search');
      if (search) search.value = category;
      switchScreen('bills');
      renderBillList();
      showToast(`Category filter: ${category}`);
    }
    function getPaidMinor(bill) {
      return (bill.transactions || []).filter(transaction => transaction.status !== 'VOIDED').reduce((sum, transaction) => sum + Number(transaction.amountMinor || 0), 0);
    }
    function getBillStatus(bill) {
      if (bill.status === 'cancelled') return 'cancelled';
      const paid = getPaidMinor(bill);
      const target = Number(bill.targetMinor || 0);
      if (paid > target) return 'overpaid';
      if (target > 0 && paid === target) return 'settled';
      if (bill.dueDate && bill.dueDate < billDateFromToday()) return 'overdue';
      return paid > 0 ? 'partial' : 'pending';
    }
    function getBillProgress(bill) {
      return Number(bill.targetMinor) > 0 ? Math.round(getPaidMinor(bill) / Number(bill.targetMinor) * 100) : 0;
    }
    function formatBillAmount(minor, currency = 'CNY') {
      const symbols = { CNY: '¥', USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
      const value = Number(minor || 0);
      const amount = (Math.abs(value) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return `${value < 0 ? '-' : ''}${symbols[currency] || currency} ${amount}`;
    }
    function parseAmountToMinor(value) {
      const normalized = String(value || '').trim();
      if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
      const [whole, fraction = ''] = normalized.split('.');
      const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
      return Number.isSafeInteger(minor) ? minor : null;
    }
    function getBillStatusMeta(status) {
      return {
        pending: { label: 'Pending', className: 'bg-emerald-50 text-emerald-600' },
        partial: { label: 'Partially settled', className: 'bg-blue-50 text-brand-600' },
        settled: { label: 'Settled', className: 'bg-slate-100 text-slate-500' },
        overdue: { label: 'Overdue', className: 'bg-red-50 text-red-500' },
        cancelled: { label: 'Canceled', className: 'bg-slate-100 text-slate-400' },
        overpaid: { label: 'Overpaid', className: 'bg-purple-50 text-purple-600' }
      }[status] || { label: 'Pending', className: 'bg-slate-100 text-slate-500' };
    }
    function updateBillFilterOptions() {
      const bills = billDirectory.filter(bill => bill.direction === billListState.direction);
      const fill = (id, values, allLabel) => {
        const select = document.getElementById(id);
        if (!select) return;
        const current = select.value;
        select.innerHTML = `<option value="all">${allLabel}</option>` + values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
        select.value = values.includes(current) ? current : 'all';
      };
      fill('bill-category-filter', [...new Set(bills.map(bill => bill.category).filter(Boolean))].sort(), 'All categories');
      fill('bill-counterparty-filter', [...new Set(bills.map(bill => bill.counterparty).filter(Boolean))].sort(), 'All contacts');
      document.getElementById('bill-category-filter').value = billListState.category;
      document.getElementById('bill-counterparty-filter').value = billListState.counterparty;
      const statusSelect = document.getElementById('bill-status-filter');
      if (statusSelect) {
        const labels = { all: 'All statuses', pending: 'Pending', partial: 'Partially settled', settled: 'Settled', overdue: 'Overdue', cancelled: 'Canceled', overpaid: 'Overpaid' };
        statusSelect.innerHTML = Object.entries(labels).map(([status, label]) => {
          const count = status === 'all' ? bills.length : bills.filter(bill => getBillStatus(bill) === status).length;
          return `<option value="${status}">${label} (${count})</option>`;
        }).join('');
        statusSelect.value = billListState.status;
      }
    }
    function updateBillTimeControls() {
      const start = document.getElementById('bill-time-start');
      const end = document.getElementById('bill-time-end');
      if (start) start.value = billListState.timeStart;
      if (end) end.value = billListState.timeEnd;
    }
    function renderBillList() {
      const direction = billListState.direction;
      const query = (document.getElementById('bill-search')?.value || '').trim().toLowerCase();
      const isTransaction = direction === 'transaction';
      updateBillFilterOptions();
      updateBillTimeControls();
      document.querySelectorAll('#bill-type-tabs [data-bill-type]').forEach(tab => {
        const selected = tab.dataset.billType === direction;
        tab.classList.toggle('text-brand-600', selected);
        tab.classList.toggle('border-b-2', selected);
        tab.classList.toggle('border-brand-600', selected);
        tab.classList.toggle('text-slate-400', !selected);
        tab.setAttribute('aria-selected', String(selected));
      });
      document.getElementById('bill-advanced-filters')?.classList.toggle('hidden', isTransaction);
      document.getElementById('bill-sort-row')?.classList.toggle('hidden', isTransaction);
      document.getElementById('bill-list')?.classList.toggle('hidden', isTransaction);
      document.getElementById('bill-add-label').textContent = isTransaction ? 'New transaction' : `New ${direction === 'payable' ? 'payable' : 'receivable'}`;
      document.getElementById('bill-search').placeholder = isTransaction ? 'Search transactions by ID, account or description' : 'Search by bill number, contact or description';
      document.getElementById('transaction-area').classList.toggle('hidden', !isTransaction);
      if (isTransaction) { renderTransactions(query); return; }
      const directionBills = billDirectory.filter(bill => bill.direction === direction);
      const now = new Date();
      const startDate = billListState.timeStart;
      const endDate = billListState.timeEnd;
      const bills = directionBills.filter(bill => {
        const matchesQuery = !query || [bill.billNo, bill.counterparty, bill.subject, bill.category].join(' ').toLowerCase().includes(query);
        const billDate = bill.dueDate || (bill.createdAt || '').slice(0, 10);
        const matchesTime = (!startDate || billDate >= startDate) && (!endDate || billDate <= endDate);
        return matchesQuery && matchesTime && (billListState.category === 'all' || bill.category === billListState.category) && (billListState.counterparty === 'all' || bill.counterparty === billListState.counterparty) && (billListState.status === 'all' || getBillStatus(bill) === billListState.status);
      });
      bills.sort((a, b) => {
        if (billListState.sort === 'due-asc') return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
        if (billListState.sort === 'due-desc') return (b.dueDate || '0000-00-00').localeCompare(a.dueDate || '0000-00-00');
        if (billListState.sort === 'amount-asc') return a.targetMinor - b.targetMinor;
        if (billListState.sort === 'amount-desc') return b.targetMinor - a.targetMinor;
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      });
      document.getElementById('bill-result-count').textContent = `${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}`;
      const isPayable = direction === 'payable';
      const directionColor = isPayable ? 'amber' : 'brand';
      document.getElementById('bill-list').innerHTML = bills.map(bill => {
        const paid = getPaidMinor(bill);
        const remaining = bill.targetMinor - paid;
        const progress = getBillProgress(bill);
        const status = getBillStatus(bill);
        const meta = getBillStatusMeta(status);
        const remainingColor = status === 'overdue' ? 'text-red-500' : status === 'settled' ? 'text-emerald-600' : isPayable ? 'text-amber-600' : 'text-brand-600';
        return `<button type="button" onclick="openBillDetail('${escapeHtml(bill.id)}')" class="w-full text-left bg-white p-3.5 rounded-2xl border border-slate-100 shadow-sm cursor-pointer hover:border-${directionColor}-300 transition">
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-50">
            <div class="flex min-w-0 items-center space-x-2"><i class="fa-regular fa-building text-${directionColor}-600 text-xs"></i><span class="font-bold text-xs text-slate-800 truncate">${escapeHtml(bill.counterparty)}</span></div>
            <span class="shrink-0 px-2 py-0.5 ${meta.className} text-[10px] rounded font-semibold">${meta.label}</span>
          </div>
          <div class="py-2.5 text-xs">
            <div class="text-[11px] text-slate-400 truncate">${escapeHtml(bill.subject)} · ${escapeHtml(bill.billNo)}</div>
            <div class="grid grid-cols-3 gap-1 pt-2">
              <div><div class="text-[10px] text-slate-400">Bill amount</div><div class="font-semibold text-slate-800 mt-0.5">${formatBillAmount(bill.targetMinor, bill.currency)}</div></div>
              <div><div class="text-[10px] text-slate-400">${isPayable ? 'Paid amount' : 'Received amount'}</div><div class="font-semibold text-slate-800 mt-0.5">${formatBillAmount(paid, bill.currency)}</div></div>
              <div><div class="text-[10px] text-slate-400">Remaining</div><div class="font-semibold ${remainingColor} mt-0.5">${formatBillAmount(remaining, bill.currency)}</div></div>
            </div>
            <div class="pt-2"><div class="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden"><div class="bg-${directionColor}-500 h-full rounded-full" style="width:${Math.min(100, Math.max(0, progress))}%"></div></div><div class="text-[9px] text-slate-400 text-right mt-1">${progress}%</div></div>
          </div>
          <div class="pt-2 border-t border-slate-50 text-[10px] text-slate-400 flex justify-between"><span>Due date: ${escapeHtml(bill.dueDate || 'Not set')}</span><span class="text-${directionColor}-600">${isPayable ? 'Payable' : 'Receivable'}</span></div>
        </button>`;
      }).join('') || `<div class="bg-white rounded-2xl border border-dashed border-slate-200 px-4 py-10 text-center"><i class="fa-regular fa-file-lines text-2xl text-slate-300"></i><p class="mt-2 text-xs text-slate-400">${query || billListState.status !== 'all' ? 'No matching bills' : `No ${isPayable ? 'payables' : 'receivables'} yet`}</p><button type="button" onclick="openBillForm('${direction}')" class="mt-3 text-xs font-medium text-brand-600">Create a bill</button></div>`;
    }
    function setupBillFilters() {
      document.getElementById('bill-detail-content').onclick = event => {
        const row = event.target.closest('[data-linked-transaction-id]');
        if (row) openTransactionDetail(row.dataset.linkedTransactionId, selectedBillId);
      };
      document.querySelectorAll('#bill-type-tabs [data-bill-type]').forEach(tab => tab.addEventListener('click', () => {
        billListState.direction = tab.dataset.billType;
        Object.assign(billListState, { status: 'all', category: 'all', counterparty: 'all' });
        renderBillList();
      }));
      document.getElementById('bill-status-filter')?.addEventListener('change', event => {
        billListState.status = event.target.value;
        renderBillList();
      });
      document.getElementById('bill-search')?.addEventListener('input', renderBillList);
      ['bill-category-filter', 'bill-counterparty-filter'].forEach(id => document.getElementById(id)?.addEventListener('change', event => {
        billListState[id === 'bill-category-filter' ? 'category' : 'counterparty'] = event.target.value;
        renderBillList();
      }));
      ['bill-time-start', 'bill-time-end'].forEach(id => document.getElementById(id)?.addEventListener('change', event => {
        billListState[id === 'bill-time-start' ? 'timeStart' : 'timeEnd'] = event.target.value;
        renderBillList();
      }));
      document.getElementById('bill-filter-reset')?.addEventListener('click', () => {
        Object.assign(billListState, { status: 'all', category: 'all', counterparty: 'all', timeStart: '', timeEnd: '' });
        const search = document.getElementById('bill-search');
        if (search) search.value = '';
        renderBillList();
      });
      document.getElementById('bill-sort')?.addEventListener('change', event => {
        billListState.sort = event.target.value;
        renderBillList();
      });
      renderBillList();
    }
    function handleBillAdd() {
      if (billListState.direction === 'transaction') switchScreen('add');
      else openBillForm(billListState.direction);
    }
    function openBillDetail(id, returnScreen = 'bills') {
      const bill = billDirectory.find(item => item.id === id);
      if (!bill) return;
      selectedBillId = id;
      detailReturnScreen = returnScreen;
      renderBillDetail();
      switchScreen('detail');
    }
    function closeBillDetail() {
      switchScreen(detailReturnScreen || 'bills');
      if ((detailReturnScreen || 'bills') === 'bills') renderBillList();
    }
    function billDetailRow(label, value) {
      return `<div class="flex justify-between gap-4"><span class="shrink-0 text-slate-400">${label}</span><span class="text-right text-slate-700 break-words">${escapeHtml(value || 'Not provided')}</span></div>`;
    }
    function formatBillDateTime(value) {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-US', { hour12: false });
    }
    function getBillReminderLabel(reminder) {
      if (reminder.type === 'custom') return reminder.customAt ? reminder.customAt.replace('T', ' ') : 'Custom date and time';
      return { '7d': '7 days before due', '3d': '3 days before due', '0d': 'On the due date' }[reminder.type] || 'Custom date and time';
    }
    function renderBillDetail() {
      let bill = billDirectory.find(item => item.id === selectedBillId);
      if (!bill && billDirectory.length) {
        bill = billDirectory[0];
        selectedBillId = bill.id;
      }
      const container = document.getElementById('bill-detail-content');
      if (!container) return;
      document.getElementById('bill-detail-actions').classList.toggle('hidden', !bill);
      if (!bill) {
        container.innerHTML = '<div class="bg-white rounded-2xl border border-dashed border-slate-200 py-12 text-center text-xs text-slate-400">This bill is unavailable.</div>';
        return;
      }
      document.getElementById('bill-edit').onclick = () => openBillForm(bill.direction, bill.id);
      document.getElementById('bill-delete').onclick = () => requestBillDelete(bill.id);
      const isPayable = bill.direction === 'payable';
      const actionLabel = isPayable ? 'Record payment' : 'Record receipt';
      const paidLabel = isPayable ? 'Paid amount' : 'Received amount';
      const directionColor = isPayable ? 'amber' : 'brand';
      const paid = getPaidMinor(bill);
      const progress = getBillProgress(bill);
      const status = getBillStatus(bill);
      const meta = getBillStatusMeta(status);
      const transactions = bill.transactions || [];
      const reminders = bill.reminders || [];
      const attachments = bill.attachments || [];
      container.innerHTML = `
        <section class="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-3">
          <div class="flex items-start justify-between gap-3"><div class="min-w-0"><h3 class="font-bold text-sm text-slate-800 break-words">${escapeHtml(bill.counterparty)}</h3><p class="text-[11px] text-slate-400 mt-1">${isPayable ? 'Payable' : 'Receivable'} ${escapeHtml(bill.billNo)}</p></div><span class="shrink-0 px-2.5 py-1 ${meta.className} text-xs rounded-md font-semibold">${meta.label}</span></div>
          <div class="bg-slate-50 p-3 rounded-xl space-y-2 text-xs">
            ${billDetailRow('Description', bill.subject)}
            <div class="flex justify-between"><span class="text-slate-400">Bill amount</span><span class="text-slate-800 font-bold">${formatBillAmount(bill.targetMinor, bill.currency)}</span></div>
            <div class="flex justify-between"><span class="text-slate-400">${paidLabel}</span><span class="text-slate-800 font-medium">${formatBillAmount(paid, bill.currency)}</span></div>
            <div class="flex justify-between"><span class="text-slate-400">Remaining</span><span class="${status === 'overdue' ? 'text-red-500' : 'text-slate-800'} font-bold">${formatBillAmount(bill.targetMinor - paid, bill.currency)}</span></div>
            <div class="pt-2"><div class="flex justify-between text-[10px] text-slate-400 mb-1"><span>Progress</span><span>${progress}%</span></div><div class="w-full bg-slate-200 h-2 rounded-full overflow-hidden"><div class="bg-${directionColor}-500 h-full rounded-full" style="width:${Math.min(100, Math.max(0, progress))}%"></div></div></div>
          </div>
          <div class="space-y-2 text-xs pt-1 border-t border-slate-50">
            ${billDetailRow('Currency', bill.currency)}${billDetailRow('Due date', bill.dueDate || 'Not set')}${billDetailRow('Category', bill.category)}${billDetailRow('Tags', (bill.tags || []).join(' / '))}${billDetailRow('Expected payment method', bill.paymentMethod)}${billDetailRow('Notes', bill.remark)}
          </div>
        </section>
        <section class="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-3">
          <div class="flex items-center justify-between"><h3 class="font-bold text-xs text-slate-800">Linked transactions (${transactions.length})</h3><button type="button" onclick="openBillTransaction('${escapeHtml(bill.id)}')" class="text-xs text-brand-600 font-medium"><i class="fa-solid fa-plus text-[10px] mr-1"></i>${actionLabel}</button></div>
          ${transactions.length ? transactions.map(transaction => `
            <button type="button" data-linked-transaction-id="${escapeHtml(transaction.id)}" class="flex w-full items-center gap-2 rounded-xl bg-slate-50 p-2.5 text-left text-xs hover:bg-slate-100 focus-visible:outline-brand-600">
              <span class="flex min-w-0 flex-1 items-center gap-3">
                <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-${directionColor}-100 text-${directionColor}-600"><i class="fa-solid fa-receipt" aria-hidden="true"></i></span>
                <span class="min-w-0">
                  <span class="block font-medium text-slate-800">${escapeHtml(transaction.occurredAt)}</span>
                  <span class="block truncate text-[10px] text-slate-400">${escapeHtml(transaction.account)}</span>
                </span>
              </span>
              <span class="shrink-0 text-right">
                <span class="block font-bold text-slate-800">${formatBillAmount(transaction.amountMinor, bill.currency)}</span>
                ${transaction.status === 'VOIDED' ? '<span class="text-[9px] text-slate-400">Voided</span>' : ''}
              </span>
              <i class="fa-solid fa-chevron-right shrink-0 text-[10px] text-slate-400" aria-hidden="true"></i>
            </button>`).join('') : '<div class="rounded-xl border border-dashed border-slate-200 py-5 text-center text-[10px] text-slate-400">No linked transactions</div>'}
        </section>
        <section class="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-2"><h3 class="font-bold text-xs text-slate-800">Reminders (${reminders.length})</h3>${reminders.length ? reminders.map(reminder => `<div class="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600"><i class="fa-regular fa-bell text-brand-500"></i>${escapeHtml(getBillReminderLabel(reminder))}</div>`).join('') : '<p class="text-[10px] text-slate-400">No reminders</p>'}</section>
        <section class="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-2"><h3 class="font-bold text-xs text-slate-800">Attachments (${attachments.length})</h3>${attachments.length ? attachments.map(file => `<div class="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs"><i class="fa-regular ${String(file.type).includes('pdf') ? 'fa-file-pdf text-red-400' : 'fa-file-image text-brand-500'}"></i><span class="min-w-0 flex-1 truncate text-slate-600">${escapeHtml(file.name)}</span><span class="text-[9px] text-slate-400">${formatBillFileSize(file.size)}</span></div>`).join('') : '<p class="text-[10px] text-slate-400">No attachments</p>'}</section>
        <section class="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-2 text-[10px]"><h3 class="font-bold text-xs text-slate-800">Change history</h3><div class="flex justify-between text-slate-400"><span>Created</span><span>${formatBillDateTime(bill.createdAt)}</span></div><div class="flex justify-between text-slate-400"><span>Last updated</span><span>${formatBillDateTime(bill.updatedAt)}</span></div></section>
      `;
    }
    function setBillFormDirection(direction) {
      if (editingBillId && direction !== billFormDirection) {
        showToast('The direction of an existing bill cannot be changed.');
        return;
      }
      billFormDirection = direction === 'payable' ? 'payable' : 'receivable';
      const isPayable = billFormDirection === 'payable';
      document.getElementById('bill-form-title').textContent = `${editingBillId ? 'Edit' : 'New'} ${isPayable ? 'payable' : 'receivable'}`;
      document.getElementById('bill-form-direction-badge').textContent = isPayable ? 'Payable' : 'Receivable';
      document.getElementById('bill-form-direction-badge').className = `shrink-0 text-right text-[10px] font-semibold ${isPayable ? 'text-amber-600' : 'text-brand-600'}`;
      document.getElementById('bill-save-button').textContent = `Save ${isPayable ? 'payable' : 'receivable'}`;
      ['receivable', 'payable'].forEach(value => {
        const button = document.getElementById(`bill-direction-${value}`);
        button.classList.toggle('is-selected', value === billFormDirection);
        button.classList.toggle('text-slate-500', value !== billFormDirection);
        button.disabled = Boolean(editingBillId);
        button.classList.toggle('opacity-70', Boolean(editingBillId));
      });
    }
    function openBillForm(direction = 'receivable', id = null) {
      editingBillId = id;
      const bill = id ? billDirectory.find(item => item.id === id) : null;
      billFormDirection = bill?.direction || (direction === 'payable' ? 'payable' : 'receivable');
      const form = document.getElementById('bill-form');
      form.reset();
      const options = [...new Set([...contactDirectory.map(contact => contact.name), ...(bill ? [bill.counterparty] : [])])];
      document.getElementById('bill-counterparty-options').innerHTML = options.map(name => `<option value="${escapeHtml(name)}"></option>`).join('');
      document.getElementById('bill-counterparty').value = bill?.counterparty || '';
      document.getElementById('bill-subject').value = bill?.subject || '';
      document.getElementById('bill-target-amount').value = bill ? (bill.targetMinor / 100).toFixed(2) : '';
      document.getElementById('bill-currency').value = bill?.currency || 'CNY';
      document.getElementById('bill-due-date').value = bill?.dueDate || '';
      document.getElementById('bill-category').value = bill?.category || '';
      document.getElementById('bill-payment-method').value = bill?.paymentMethod || '';
      document.getElementById('bill-remark').value = bill?.remark || '';
      document.querySelectorAll('input[name="bill-tag"]').forEach(input => { input.checked = Boolean(bill?.tags?.includes(input.value)); });
      billFormAttachments = JSON.parse(JSON.stringify(bill?.attachments || []));
      billFormReminders = JSON.parse(JSON.stringify(bill?.reminders || []));
      document.getElementById('bill-reminder-type').value = '7d';
      toggleCustomReminder();
      setBillFormDirection(billFormDirection);
      renderBillFormExtras();
      switchScreen('bill-form');
    }
    function closeBillForm() {
      if (editingBillId) {
        selectedBillId = editingBillId;
        renderBillDetail();
        switchScreen('detail');
      } else {
        switchScreen('bills');
        renderBillList();
      }
    }
    function toggleCustomReminder() {
      const custom = document.getElementById('bill-reminder-type').value === 'custom';
      document.getElementById('bill-reminder-custom').classList.toggle('hidden', !custom);
    }
    function addBillReminder() {
      const type = document.getElementById('bill-reminder-type').value;
      const customAt = document.getElementById('bill-reminder-custom').value;
      if (type !== 'custom' && !document.getElementById('bill-due-date').value) {
        showToast('Select a due date first.');
        return;
      }
      if (type === 'custom' && !customAt) {
        showToast('Select a custom reminder time.');
        return;
      }
      if (billFormReminders.some(reminder => reminder.type === type && (reminder.customAt || '') === (type === 'custom' ? customAt : ''))) {
        showToast('This reminder is already set.');
        return;
      }
      billFormReminders.push({ id: `rem-${Date.now()}`, type, customAt: type === 'custom' ? customAt : '' });
      document.getElementById('bill-reminder-custom').value = '';
      renderBillFormExtras();
    }
    function removeBillReminder(id) {
      billFormReminders = billFormReminders.filter(reminder => reminder.id !== id);
      renderBillFormExtras();
    }
    function handleBillAttachments(event) {
      const files = [...event.target.files];
      for (const file of files) {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const isImage = file.type.startsWith('image/');
        if (!isPdf && !isImage) { showToast('Only images and PDF files are supported.'); continue; }
        if (file.size > 10 * 1024 * 1024) { showToast(`${file.name} exceeds 10 MB.`); continue; }
        billFormAttachments.push({ id: `file-${Date.now()}-${file.lastModified}`, name: file.name, type: file.type || (isPdf ? 'application/pdf' : 'image'), size: file.size });
      }
      event.target.value = '';
      renderBillFormExtras();
    }
    function removeBillAttachment(id) {
      billFormAttachments = billFormAttachments.filter(file => file.id !== id);
      renderBillFormExtras();
    }
    function formatBillFileSize(size) {
      const value = Number(size || 0);
      return value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.ceil(value / 1024))}KB`;
    }
    function renderBillFormExtras() {
      document.getElementById('bill-reminder-list').innerHTML = billFormReminders.map(reminder => `<div class="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600"><i class="fa-regular fa-bell text-brand-500"></i><span class="flex-1">${escapeHtml(getBillReminderLabel(reminder))}</span><button type="button" onclick="removeBillReminder('${escapeHtml(reminder.id)}')" aria-label="Remove reminder" class="text-slate-400 hover:text-red-500"><i class="fa-solid fa-xmark"></i></button></div>`).join('') || '<p class="text-[10px] text-slate-400">No reminders added</p>';
      document.getElementById('bill-attachment-list').innerHTML = billFormAttachments.map(file => `<div class="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"><i class="fa-regular ${String(file.type).includes('pdf') ? 'fa-file-pdf text-red-400' : 'fa-file-image text-brand-500'}"></i><div class="min-w-0 flex-1"><div class="truncate text-slate-600">${escapeHtml(file.name)}</div><div class="text-[9px] text-slate-400">${formatBillFileSize(file.size)}</div></div><button type="button" onclick="removeBillAttachment('${escapeHtml(file.id)}')" aria-label="Remove attachment" class="text-slate-400 hover:text-red-500"><i class="fa-solid fa-xmark"></i></button></div>`).join('');
    }
    function generateBillNo(direction) {
      const prefix = direction === 'payable' ? 'AP' : 'AR';
      const date = billDateFromToday().replaceAll('-', '');
      const sameDay = billDirectory.filter(bill => bill.billNo?.startsWith(`${prefix}${date}`)).length;
      let sequence = sameDay + 1;
      let billNo = `${prefix}${date}${String(sequence).padStart(3, '0')}`;
      while (billDirectory.some(bill => bill.billNo === billNo)) {
        sequence += 1;
        billNo = `${prefix}${date}${String(sequence).padStart(3, '0')}`;
      }
      return billNo;
    }
    async function saveBillForm(event) {
      event.preventDefault();
      const existing = editingBillId ? billDirectory.find(bill => bill.id === editingBillId) : null;
      const targetMinor = parseAmountToMinor(document.getElementById('bill-target-amount').value);
      if (targetMinor === null || targetMinor <= 0) { showToast('Enter an amount greater than zero with up to two decimal places.'); return; }
      const paid = existing ? getPaidMinor(existing) : 0;
      if (targetMinor < paid) { showToast(`Bill amount cannot be less than the ${existing.direction === 'payable' ? 'paid' : 'received'} amount of ${formatBillAmount(paid, existing.currency)}.`); return; }
      const now = new Date().toISOString();
      const data = {
        id: existing?.id || `bill-${Date.now()}`,
        billNo: existing?.billNo || generateBillNo(billFormDirection),
        direction: billFormDirection,
        counterparty: document.getElementById('bill-counterparty').value.trim(),
        subject: document.getElementById('bill-subject').value.trim(),
        targetMinor,
        currency: document.getElementById('bill-currency').value,
        dueDate: document.getElementById('bill-due-date').value,
        category: document.getElementById('bill-category').value,
        tags: [...document.querySelectorAll('input[name="bill-tag"]:checked')].map(input => input.value),
        paymentMethod: document.getElementById('bill-payment-method').value,
        remark: document.getElementById('bill-remark').value.trim(),
        attachments: billFormAttachments,
        reminders: billFormReminders,
        transactions: existing?.transactions || [],
        status: existing?.status === 'cancelled' ? 'cancelled' : null,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };
      if (!data.counterparty || !data.subject) { showToast('Enter a contact and a description.'); return; }
      try { if (existing) await repo.updateBill(data.id, data); else await repo.createBill(data); }
      catch (err) { showToast('Could not save: ' + err.message); return; }
      if (existing) billDirectory[billDirectory.indexOf(existing)] = data;
      else billDirectory.unshift(data);
      billListState.direction = data.direction;
      billListState.status = 'all';
      selectedBillId = data.id;
      if (!existing) detailReturnScreen = 'bills';
      editingBillId = null;
      renderBillList();
      renderBillDetail();
      switchScreen('detail');
      showToast(`${data.direction === 'payable' ? 'Payable' : 'Receivable'} saved.`);
    }
    function requestBillDelete(id) {
      const bill = billDirectory.find(item => item.id === id);
      if (!bill) return;
      if ((bill.transactions || []).length) { showToast('This bill has linked transactions and cannot be deleted.'); return; }
      if (getBillStatus(bill) === 'settled') { showToast('Settled bills cannot be deleted.'); return; }
      confirmDeletion('Delete bill', `Delete “${bill.subject}” (bill ${bill.billNo})? This action cannot be undone.`, async () => {
        await repo.deleteBill(id);
        billDirectory = billDirectory.filter(item => item.id !== id);
        selectedBillId = null;
        switchScreen('bills');
        showToast('Bill deleted.');
      });
    }
    function closeDeleteConfirmation() {
      if (!document.getElementById('delete-confirmation-submit').disabled) document.getElementById('bill-delete-modal').close();
    }
    function confirmDeletion(title, message, onConfirm) {
      const dialog = document.getElementById('bill-delete-modal');
      if (dialog.open) return;
      const cancel = document.getElementById('delete-confirmation-cancel');
      const submit = document.getElementById('delete-confirmation-submit');
      const errorText = document.getElementById('delete-confirmation-error');
      document.getElementById('bill-delete-title').textContent = title;
      document.getElementById('bill-delete-message').textContent = message;
      errorText.textContent = '';
      cancel.onclick = closeDeleteConfirmation;
      dialog.oncancel = event => {
        event.preventDefault();
        closeDeleteConfirmation();
      };
      submit.onclick = async () => {
        cancel.disabled = submit.disabled = true;
        errorText.textContent = '';
        try {
          await onConfirm();
          dialog.close();
        } catch (error) {
          errorText.textContent = 'Could not delete: ' + error.message;
        } finally {
          cancel.disabled = submit.disabled = false;
        }
      };
      dialog.showModal();
    }
    function openBillTransaction(id) {
      switchScreen('add', id);
    }
    window.openBillDetail = openBillDetail;
    window.openBillForm = openBillForm;
    window.closeBillForm = closeBillForm;
    window.closeBillDetail = closeBillDetail;
    window.setBillFormDirection = setBillFormDirection;
    window.saveBillForm = saveBillForm;
    window.handleBillAdd = handleBillAdd;
    window.toggleCustomReminder = toggleCustomReminder;
    window.addBillReminder = addBillReminder;
    window.removeBillReminder = removeBillReminder;
    window.handleBillAttachments = handleBillAttachments;
    window.removeBillAttachment = removeBillAttachment;
    window.openBillTransaction = openBillTransaction;
    // Loaded from the local database (repo) at startup; empty until then.
    const contactDirectory = [];
    let editingContactId=null;
    let recentContactIds=['cp-1','cp-2','cp-3'];
    function contactCounts(key){const map={}; contactDirectory.forEach(c=>{const v=c[key]; map[v]=(map[v]||0)+1}); return Object.entries(map).sort((a,b)=>b[1]-a[1]);}
    function legendHtml(items,total,colors){return items.map(([name,n],i)=>`<div class="flex items-center gap-1"><span class="w-2 h-2 rounded-full shrink-0" style="background:${colors[i%colors.length]}"></span><span class="min-w-0 truncate text-slate-600">${name}</span><span class="ml-auto whitespace-nowrap font-medium text-slate-700 pl-1">${n} (${Math.round(n/total*100)}%)</span></div>`).join('')}
    function renderContactDonut(chartId, totalId, items, total, colors){const svg=document.getElementById(chartId); if(!svg)return; const r=15.9, cx=18, cy=18; let offset=0; svg.innerHTML=`<circle cx="${cx}" cy="${cy}" r="${r}" pathLength="100" stroke="#f1f5f9" stroke-width="5" fill="none"></circle>`+(total?items.map(([name,n],i)=>{const pct=n/total*100, gap=Math.min(1,pct/4), dash=Math.max(0,pct-gap); const el=`<circle cx="${cx}" cy="${cy}" r="${r}" pathLength="100" stroke="${colors[i%colors.length]}" stroke-width="5" stroke-linecap="butt" fill="none" stroke-dasharray="${dash} ${100-dash}" stroke-dashoffset="${-offset}"></circle>`; offset+=pct; return el;}).join(''):''); const totalEl=document.getElementById(totalId); if(totalEl)totalEl.textContent=total;}
    function renderContactDashboard(){const total=contactDirectory.length, customers=contactDirectory.filter(c=>c.role==='Customer'||c.role==='Customer and vendor').length, suppliers=contactDirectory.filter(c=>c.role==='Vendor'||c.role==='Customer and vendor').length; const currentRole=document.getElementById('contact-role-filter')?.value||'all'; document.getElementById('contact-metrics').innerHTML=[['Total contacts',total,'blue','all'],['Customer',customers,'emerald','Customer'],['Vendor',suppliers,'amber','Vendor']].map(([label,n,color,roleVal])=>`<button type="button" onclick="filterContactMetric('${label}')" aria-pressed="${currentRole===roleVal}" class="contact-metric-card text-left bg-white p-2 rounded-xl border border-slate-100 shadow-sm${currentRole===roleVal?' is-active':''}"><span class="text-[10px] text-slate-400 block">${label}</span><span class="text-lg font-bold text-slate-800">${n}</span><span class="text-[9px] text-${color}-600 block mt-0.5">Contacts</span></button>`).join(''); const type=contactCounts('type'), role=contactCounts('role'), region=contactCounts('region'), country=contactCounts('country'); document.getElementById('contact-type-total').textContent=total; document.getElementById('contact-role-total').textContent=total; document.getElementById('contact-type-legend').innerHTML=legendHtml(type,total,['#2563eb','#10b981','#94a3b8']); document.getElementById('contact-role-legend').innerHTML=legendHtml(role,total,['#2563eb','#f59e0b','#8b5cf6']); document.getElementById('contact-region-legend').innerHTML=legendHtml(region,total,['#2563eb','#10b981','#f59e0b']); document.getElementById('contact-country-legend').innerHTML=legendHtml(country,total,['#2563eb','#10b981','#f59e0b']); renderContactDonut('contact-type-chart','contact-type-total',type,total,['#2563eb','#10b981','#94a3b8']); renderContactDonut('contact-role-chart','contact-role-total',role,total,['#2563eb','#f59e0b','#8b5cf6']); renderContactDonut('contact-region-chart','contact-region-total',region,total,['#2563eb','#10b981','#f59e0b']); renderContactDonut('contact-country-chart','contact-country-total',country,total,['#2563eb','#10b981','#f59e0b']);}
    function renderContactResults(){const q=(document.getElementById('contact-search')?.value||'').trim().toLowerCase(), role=document.getElementById('contact-role-filter')?.value||'all', type=document.getElementById('contact-type-filter')?.value||'all', status=document.getElementById('contact-status-filter')?.value||'all', isRecent=!q&&role==='all'&&type==='all'&&status==='all'; let results=contactDirectory.filter(c=>(!q||[c.name,c.short,c.contact,c.phone].join(' ').toLowerCase().includes(q))&&(role==='all'||c.role===role)&&(type==='all'||c.type===type)&&(status==='all'||c.status===status)); if(isRecent){results.sort((a,b)=>(recentContactIds.includes(a.id)?recentContactIds.indexOf(a.id):999)-(recentContactIds.includes(b.id)?recentContactIds.indexOf(b.id):999));} document.getElementById('contact-list-title').textContent=isRecent?'Recent contacts':'Search results'; document.getElementById('contact-result-count').textContent=`${results.length} ${results.length === 1 ? 'contact' : 'contacts'}`; document.getElementById('contact-result-list').innerHTML=results.map(c=>`<div class="bg-white rounded-xl border border-slate-100 shadow-sm p-3"><div class="flex items-center justify-between gap-2"><button class="flex items-center gap-2 min-w-0 text-left" onclick="openContactDetail('${c.id}')"><span class="w-9 h-9 shrink-0 rounded-lg bg-${c.color}-50 text-${c.color}-600 font-bold text-xs flex items-center justify-center">${c.initial}</span><span class="min-w-0"><span class="flex items-center gap-1.5"><span class="font-bold text-xs text-slate-800 truncate">${c.name}</span><span class="px-1.5 py-0.5 rounded text-[9px] ${c.role==='Vendor'?'bg-amber-50 text-amber-600':c.role==='Customer and vendor'?'bg-indigo-50 text-indigo-600':'bg-emerald-50 text-emerald-600'}">${c.role}</span></span><span class="text-[10px] text-slate-400 block mt-0.5">${c.contact} · ${c.region} · ${c.country}</span></span></button><div class="text-right shrink-0"><span class="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] ${c.status==='Active'?'bg-emerald-50 text-emerald-600':'bg-slate-100 text-slate-500'}"><span class="text-[8px]">●</span>${c.status==='Active'?'Active':'Inactive'}</span></div></div><div class="flex justify-end items-center gap-3 mt-2 pt-2 border-t border-slate-100"><span class="mr-auto text-[9px] text-slate-400">Status</span><button onclick="openContactForm('${c.id}')" class="text-[10px] text-brand-600">Edit</button><button onclick="toggleContactStatus('${c.id}')" class="text-[10px] text-slate-500">${c.status==='Active'?'Deactivate':'Activate'}</button><button onclick="removeContact('${c.id}')" class="text-[10px] text-red-500">Delete</button></div></div>`).join('')||'<div class="bg-white rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-400">No matching contacts</div>';}
    function filterContactMetric(label){const roleFilter=document.getElementById('contact-role-filter'); if(!roleFilter)return; const target=label==='Customer'?'Customer':label==='Vendor'?'Vendor':'all'; roleFilter.value=(roleFilter.value===target&&target!=='all')?'all':target; renderContactDashboard(); renderContactResults();}
    function setupContactFilters(){['contact-search','contact-role-filter','contact-type-filter','contact-status-filter'].forEach(id=>{const el=document.getElementById(id); el?.addEventListener(el.tagName==='INPUT'?'input':'change',renderContactResults)}); document.getElementById('contact-role-filter')?.addEventListener('change',renderContactDashboard); document.getElementById('contact-search-clear')?.addEventListener('click',()=>{document.getElementById('contact-search').value='';renderContactResults()}); document.getElementById('contact-filter-reset')?.addEventListener('click',()=>{const s=document.getElementById('contact-search');if(s)s.value='';['contact-role-filter','contact-type-filter','contact-status-filter'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='all'});renderContactDashboard();renderContactResults()}); renderContactDashboard(); renderContactResults();}
    function openContactDetail(id){const c=contactDirectory.find(x=>x.id===id); if(!c)return; recentContactIds=[id,...recentContactIds.filter(x=>x!==id)].slice(0,8); renderContactResults(); document.getElementById('contact-bills-title').textContent=c.name; document.getElementById('contact-bills-subtitle').textContent=`${c.role} · ${c.contact} · ${c.phone}`; document.getElementById('contact-bills-list').innerHTML=`<div class="bg-white rounded-xl border border-slate-100 p-3 text-xs"><div class="font-bold text-slate-800 mb-2">Contact details</div><div class="grid grid-cols-2 gap-2 text-[10px] text-slate-500"><span>Email: ${c.email}</span><span>Type: ${c.type}</span><span>Country or region: ${c.country}</span><span>Region: ${c.region}</span><span class="col-span-2">Address: ${c.address}</span>
          ${c.note ? `<div class="col-span-2 min-w-0">
            <div>Note</div>
            <div class="mt-0.5 whitespace-pre-wrap break-words text-slate-700">${escapeHtml(c.note)}</div>
          </div>` : ''}</div></div><div class="bg-white rounded-xl border border-slate-100 p-3 text-xs"><div class="font-bold text-slate-800 mb-2">Balance summary</div><div class="grid grid-cols-2 gap-2"><div class="rounded-lg bg-emerald-50 p-2"><span class="text-[10px] text-emerald-600">Accounts receivable</span><div class="font-bold text-emerald-700 mt-1">¥${c.receivable.toLocaleString()}</div></div><div class="rounded-lg bg-amber-50 p-2"><span class="text-[10px] text-amber-600">Accounts payable</span><div class="font-bold text-amber-700 mt-1">¥${c.payable.toLocaleString()}</div></div></div></div><div class="bg-white rounded-xl border border-slate-100 p-3 text-xs"><div class="font-bold text-slate-800 mb-2">Recent activity</div><div class="text-[10px] text-slate-400">Last transaction: ${c.last}, See the Bills and Transactions tabs for related activity.</div></div>`; document.getElementById('contact-detail-panel').classList.remove('hidden'); document.getElementById('contact-detail-panel').scrollIntoView({behavior:'smooth',block:'start'});}
    function closeContactDetail(){document.getElementById('contact-detail-panel')?.classList.add('hidden')}
    function openContactForm(id=null){editingContactId=id; const c=contactDirectory.find(x=>x.id===id); document.getElementById('contact-form-title').textContent=c?'Edit contact':'New contact'; document.getElementById('contact-form').reset(); if(c) Object.entries(c).forEach(([k,v])=>{const el=document.getElementById('contact-'+k);if(el)el.value=v}); document.getElementById('contact-form-modal').classList.remove('hidden');}
    function closeContactForm(){document.getElementById('contact-form-modal').classList.add('hidden')}
    async function saveContactForm(e) {
      e.preventDefault();
      const id = editingContactId;
      const data = {
        name: document.getElementById('contact-name').value.trim(),
        short: document.getElementById('contact-short').value.trim(),
        role: document.getElementById('contact-role').value,
        type: document.getElementById('contact-type').value,
        contact: document.getElementById('contact-contact').value.trim(),
        phone: document.getElementById('contact-phone').value.trim(),
        email: document.getElementById('contact-email').value.trim(),
        country: document.getElementById('contact-country').value.trim() || 'China',
        region: document.getElementById('contact-region').value.trim() || 'Other',
        address: document.getElementById('contact-address').value.trim(),
        note: document.getElementById('contact-note').value.trim(),
        status: document.getElementById('contact-status').value,
      };
      if (!data.name) {
        showToast('Enter a contact name.');
        return;
      }
      try {
        if (id) {
          await repo.updateCounterparty(id, data);
          Object.assign(contactDirectory.find(c => c.id === id), data);
        } else {
          const saved = await repo.createCounterparty({
            ...data, receivable: 0, payable: 0, last: 'None', color: 'blue', initial: data.name[0],
          });
          contactDirectory.unshift(saved);
        }
      } catch (err) {
        showToast('Could not save: ' + err.message);
        return;
      }
      closeContactForm();
      renderContactDashboard();
      renderContactResults();
      showToast(id ? 'Contact updated.' : 'Contact added.');
    }
    async function toggleContactStatus(id){const c=contactDirectory.find(x=>x.id===id);if(c){const next=c.status==='Active'?'Inactive':'Active';try{await repo.setCounterpartyStatus(id,next);}catch(err){showToast('Could not complete the action: '+err.message);return;}c.status=next;renderContactDashboard();renderContactResults();showToast(c.status === 'Active' ? 'Contact activated.' : 'Contact deactivated.')}}
    async function removeContact(id){const c=contactDirectory.find(x=>x.id===id);if(!c)return;if(c.receivable||c.payable){showToast('This contact has an outstanding balance and can only be deactivated.');return}if(confirm(`Delete “${c.name}”?`)){try{await repo.deleteCounterparty(id);}catch(err){showToast('Could not delete: '+err.message);return;}contactDirectory.splice(contactDirectory.indexOf(c),1);renderContactDashboard();renderContactResults();showToast('Contact deleted.')}}
    window.openContactForm=openContactForm; window.openContactDetail=openContactDetail; window.closeContactDetail=closeContactDetail; window.closeContactForm=closeContactForm; window.saveContactForm=saveContactForm; window.toggleContactStatus=toggleContactStatus; window.removeContact=removeContact;
    const contactBills = {};
    const contactState={name:'',range:'month',page:1,pageSize:3};
    function hideContactBills(){document.getElementById('contact-bills-panel')?.classList.add('hidden')}
    function billRemindersByDate() {
      const byDate = new Map();
      const daysBefore = { '7d': 7, '3d': 3, '0d': 0 };
      for (const bill of billDirectory) {
        if (['cancelled', 'settled', 'overpaid'].includes(getBillStatus(bill))) continue;
        for (const reminder of bill.reminders || []) {
          let day;
          if (reminder.type === 'custom') day = localDateKey(reminder.customAt);
          else if (bill.dueDate && Object.hasOwn(daysBefore, reminder.type)) {
            const due = new Date(`${bill.dueDate}T12:00:00`);
            due.setDate(due.getDate() - daysBefore[reminder.type]);
            day = localDateKey(due);
          }
          if (!day) continue;
          if (!byDate.has(day)) byDate.set(day, []);
          byDate.get(day).push({ bill, reminder });
        }
      }
      return byDate;
    }

    const systemToday = new Date();
    let calendarMonth = new Date(systemToday.getFullYear(), systemToday.getMonth(), 1);
    let selectedCalendarDate = localDateKey(systemToday);
    const calendarDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const calendarMonthName = new Intl.DateTimeFormat('en-US', { month: 'long' });
    function renderReminderList() {
      const list = document.getElementById('reminder-list');
      if (!list) return;
      const items = billRemindersByDate().get(selectedCalendarDate) || [];
      list.innerHTML = items.length ? items.map(({ bill, reminder }) => {
        const payable = bill.direction === 'payable';
        const color = payable ? 'amber' : 'emerald';
        return `<button type="button" data-reminder-bill="${escapeHtml(bill.id)}" class="w-full bg-white p-3 rounded-xl border border-slate-100 shadow-sm flex items-center justify-between text-left text-xs">
          <span class="flex items-center gap-3"><span class="w-7 h-7 shrink-0 rounded-lg bg-${color}-100 text-${color}-500 flex items-center justify-center font-bold">${payable ? 'AP' : 'AR'}</span>
            <span><span class="block font-medium text-slate-800">${payable ? 'Payment reminder' : 'Collection reminder'}</span><span class="block text-[10px] text-slate-500">${escapeHtml(bill.counterparty)}</span></span></span>
          <span class="text-right"><span class="block font-bold text-slate-800">${escapeHtml(formatBillAmount(bill.targetMinor - getPaidMinor(bill), bill.currency))}</span><span class="text-[9px] text-slate-500">${escapeHtml(getBillReminderLabel(reminder))}</span></span>
        </button>`;
      }).join('') : '<div class="bg-white p-6 rounded-xl border border-slate-100 text-center text-xs text-slate-400">No reminders for this date</div>';
    }
    function renderCalendar() {
      const grid = document.getElementById('calendar-days');
      const yearSelect = document.getElementById('calendar-year-select');
      const monthSelect = document.getElementById('calendar-month-select');
      if (!grid || !yearSelect || !monthSelect) return;
      yearSelect.value = String(calendarMonth.getFullYear());
      monthSelect.value = String(calendarMonth.getMonth());
      const firstDay = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
      const daysInMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
      const todayKey = localDateKey(new Date());
      const reminders = billRemindersByDate();
      const cells = [];
      for (let i = 0; i < firstDay.getDay(); i++) cells.push('<span></span>');
      for (let day = 1; day <= daysInMonth; day++) {
        const key = localDateKey(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day));
        const active = key === selectedCalendarDate;
        const isToday = key === todayKey;
        const isPast = key < todayKey;
        const hasReminder = reminders.has(key);
        const dayColor = active ? 'text-brand-700' : isPast ? 'text-slate-300' : 'text-slate-700';
        const todayLabel = isToday ? '<span class="text-[8px] leading-none font-semibold text-brand-600">Today</span>' : '<span class="h-2"></span>';
        cells.push(`<button type="button" data-date="${key}" aria-label="${calendarDate.format(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day))}${isToday ? ' (Today)' : ''}" aria-pressed="${active}" class="calendar-day h-9 flex flex-col items-center justify-center rounded-full ${dayColor} ${active ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-blue-50'}"><span>${day}</span>${todayLabel}${hasReminder ? '<span class="w-1.5 h-1.5 bg-red-500 rounded-full mt-0.5"></span>' : ''}</button>`);
      }
      grid.innerHTML = cells.join('');
      grid.querySelectorAll('.calendar-day').forEach(button => button.addEventListener('click', () => {
        selectedCalendarDate = button.dataset.date;
        const chosen = new Date(`${selectedCalendarDate}T00:00:00`);
        document.getElementById('selected-date-title').textContent = selectedCalendarDate === localDateKey(new Date()) ? "Today's reminders" : 'Reminders';
        document.getElementById('selected-date-label').textContent = calendarDate.format(chosen);
        renderCalendar(); renderReminderList();
      }));
    }
    function setupCalendar() {
      const yearSelect = document.getElementById('calendar-year-select');
      const monthSelect = document.getElementById('calendar-month-select');
      const todayButton = document.getElementById('calendar-today');
      document.getElementById('reminder-list').addEventListener('click', (event) => {
        const item = event.target.closest('[data-reminder-bill]');
        if (item) openBillDetail(item.dataset.reminderBill, 'reminders');
      });
      if (yearSelect && monthSelect) {
        const currentYear = new Date().getFullYear();
        for (let year = currentYear - 5; year <= currentYear + 5; year++) yearSelect.add(new Option(String(year), String(year)));
        for (let month = 0; month < 12; month++) monthSelect.add(new Option(calendarMonthName.format(new Date(currentYear, month, 1)), String(month)));
        const changeMonth = () => { calendarMonth = new Date(Number(yearSelect.value), Number(monthSelect.value), 1); renderCalendar(); };
        yearSelect.addEventListener('change', changeMonth);
        monthSelect.addEventListener('change', changeMonth);
      }
      todayButton?.addEventListener('click', () => {
        const today = new Date();
        calendarMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        selectedCalendarDate = localDateKey(today);
        document.getElementById('selected-date-title').textContent = "Today's reminders";
        document.getElementById('selected-date-label').textContent = calendarDate.format(today);
        renderCalendar();
        renderReminderList();
      });
      document.getElementById('calendar-prev')?.addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() - 1); renderCalendar(); });
      document.getElementById('calendar-next')?.addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() + 1); renderCalendar(); });
      const selected = new Date(`${selectedCalendarDate}T00:00:00`);
      document.getElementById('selected-date-label').textContent = calendarDate.format(selected);
      renderCalendar(); renderReminderList();
    }
    let editingAccountId = null;
    let accountDirectory = [];
    function accountMoney(value,currency){ return `${currency==='CNY'?'¥':currency+' '}${Number((value||0)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}`; }
    function renderAccounts(){
      const list=document.getElementById('account-list'); if(!list)return;
      const label=document.getElementById('account-count-label'); if(label) label.textContent=`Accounts (${accountDirectory.length})`;
      list.innerHTML=accountDirectory.map(a=>`<div class="bg-white p-3 rounded-xl border border-slate-100 shadow-sm text-xs"><div class="flex items-center justify-between gap-2"><div class="flex items-center space-x-3 min-w-0"><div class="w-8 h-8 shrink-0 rounded-full bg-${a.color||'blue'}-500 text-white flex items-center justify-center font-bold text-xs">${a.initial||a.name[0]}</div><div class="min-w-0"><div class="font-bold text-slate-800 truncate">${escapeHtml(a.name)}</div><div class="text-[10px] text-slate-400">${escapeHtml(a.type)} · ${escapeHtml(a.currency)} · ${a.status==='Active'?'Active':'Inactive'}</div></div></div><div class="text-right shrink-0"><div class="font-bold text-slate-800">${accountMoney(a.balance,a.currency)}</div><div class="text-[9px] text-slate-400">Opening ${accountMoney(a.opening,a.currency)}</div></div></div><div class="flex justify-end gap-3 mt-2 pt-2 border-t border-slate-100"><button onclick="openAccountForm('${a.id}')" class="text-[10px] text-brand-600">Edit</button><button onclick="toggleAccountStatus('${a.id}')" class="text-[10px] text-slate-500">${a.status==='Active'?'Deactivate':'Activate'}</button><button onclick="removeAccount('${a.id}')" class="text-[10px] text-red-500">Delete</button></div></div>`).join('') || '<div class="bg-white rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-400">No accounts</div>';
    }
    function openAccountForm(id=null){ editingAccountId=id; const a=accountDirectory.find(x=>x.id===id); document.getElementById('account-form-title').textContent=a?'Edit account':'New account'; document.getElementById('account-form').reset(); document.getElementById('account-opening').value=a ? (a.opening/100) : 0; if(a){ ['name','type','currency','status'].forEach(k=>{const el=document.getElementById('account-'+k); if(el) el.value=a[k];}); } document.getElementById('account-form-modal').classList.remove('hidden'); }
    function closeAccountForm(){ document.getElementById('account-form-modal').classList.add('hidden'); editingAccountId=null; }
    async function saveAccountForm(e){ e.preventDefault(); const name=document.getElementById('account-name').value.trim(); const openingYuan=Number(document.getElementById('account-opening').value); if(!name){showToast('Enter an account name.');return} if(!Number.isFinite(openingYuan)||openingYuan<0){showToast('Opening balance cannot be negative.');return} const existing=accountDirectory.find(x=>x.id===editingAccountId); const data={id:existing?.id||crypto.randomUUID(),name,type:document.getElementById('account-type').value,currency:document.getElementById('account-currency').value,opening:Math.round(openingYuan*100),status:document.getElementById('account-status').value,color:existing?.color||(document.getElementById('account-type').value==='Cash'?'amber':'blue'),initial:name[0]}; try{ if(existing) await repo.updateAccount(data.id,data); else await repo.createAccount(data); }catch(err){showToast('Could not save: '+err.message);return;} accountDirectory=await repo.listAccounts(); renderAccounts(); closeAccountForm(); showToast(existing?'Account updated.':'Account added.'); }
    async function toggleAccountStatus(id){ const a=accountDirectory.find(x=>x.id===id); if(!a)return; const next=a.status==='Active'?'Inactive':'Active'; try{await repo.setAccountStatus(id,next);}catch(err){showToast('Could not complete the action: '+err.message);return;} accountDirectory=await repo.listAccounts(); renderAccounts(); showToast(next === 'Active' ? 'Account activated.' : 'Account deactivated.'); }
    async function removeAccount(id){ const a=accountDirectory.find(x=>x.id===id); if(!a)return; if(Number(a.balance)!==0){showToast('This account has a nonzero balance and can only be deactivated.');return} if(confirm(`Delete “${a.name}”?`)){try{await repo.deleteAccount(id);}catch(err){showToast('Could not delete: '+err.message);return;}accountDirectory=await repo.listAccounts();renderAccounts();showToast('Account deleted.');} }
    window.openAccountForm=openAccountForm; window.closeAccountForm=closeAccountForm; window.saveAccountForm=saveAccountForm; window.toggleAccountStatus=toggleAccountStatus; window.removeAccount=removeAccount;
    function setupInteractions() {
      setupTransactions({ switchScreen, closeForm: () => switchScreen(transactionReturnScreen), showToast, openBillDetail, confirmDeletion, company: companyName, refresh: async () => {
        billDirectory = await repo.listBills(); accountDirectory = await repo.listAccounts();
        renderBillList(); renderAccounts(); await refreshHomeDashboard();
      } });
      loadCompanyName();
      setupTimeFilters();
      setupBillFilters();
      setupContactFilters();
      renderAccounts();
      setupCalendar();
      updateMetricCharts('income');
      updateTrendChart('income', selectedTimeRange);
      document.getElementById('home-currency').addEventListener('change', (event) => {
        dashboardCurrency = event.target.value;
        homeTrendSelections.category = null;
        homeTrendSelections.counterparty = null;
        renderDashboardCurrency();
      });
      document.querySelectorAll('.metric-card').forEach(card => card.addEventListener('click', () => selectMetric(card.dataset.metric)));
      document.querySelectorAll('[data-trend-mode]').forEach(button => button.addEventListener('click', () => {
        const chart = button.dataset.chart;
        const mode = button.dataset.trendMode;
        const panel = document.getElementById(`${chart}-trend-filter-panel`);
        const renderFilter = chart === 'category' ? renderCategoryTrendFilter : renderCounterpartyTrendFilter;
        if (mode === 'dimension') {
          const wasDimension = homeTrendModes[chart] === 'dimension';
          homeTrendModes[chart] = 'dimension';
          // Clicking Breakdown doubles as the filter trigger: reveal the object
          // filter panel (toggling it when we were already in dimension mode).
          const show = wasDimension ? panel?.classList.contains('hidden') : true;
          panel?.classList.toggle('hidden', !show);
          if (show) renderFilter();
        } else {
          homeTrendModes[chart] = mode;
          panel?.classList.add('hidden');
        }
        const activeMetric = document.querySelector('#page-home .metric-card.is-active')?.dataset.metric || 'income';
        updateTrendChart(activeMetric, selectedTimeRange);
      }));
      document.querySelectorAll('#category-trend-chart, #category-trend-legend').forEach(chart => chart.addEventListener('click', event => {
        const target = event.target.closest('[data-trend-name]');
        if (target?.dataset.trendName) openHomeTrendFilter(target.dataset.trendName);
      }));
      document.querySelectorAll('#page-reminders .flex.bg-slate-100 button').forEach(button => {
        button.addEventListener('click', () => {
          selectChip(button, button.parentElement);
          showToast(`View: ${button.textContent.trim()}`);
        });
      });

    }
    function handleAndroidBack() {
      for (const [id, close] of [
        ['bill-delete-modal', closeDeleteConfirmation],
        ['account-form-modal', closeAccountForm],
        ['contact-form-modal', closeContactForm],
        ['contact-detail-panel', closeContactDetail],
      ]) {
        if (document.getElementById(id)?.getClientRects().length) { close(); return true; }
      }
      switch (activeScreen) {
        case 'login':
        case 'home': return false;
        case 'detail': closeBillDetail(); break;
        case 'bill-form': closeBillForm(); break;
        case 'add': switchScreen(transactionReturnScreen); break;
        case 'transaction-detail': switchScreen('bills'); break;
        default: switchScreen('home');
      }
      return true;
    }

    async function startApp() {
      try {
        account = currentAccount();
        if (!account) {
          setupSignIn();
          return;
        }
        document.getElementById('login-form').classList.add('hidden');
        await repo.init(undefined, { databaseName: account.databaseName, seed: account.demo });
        const [bills, contacts, accounts] = await Promise.all([
          repo.listBills(), repo.listCounterparties(), repo.listAccounts(),
        ]);
        billDirectory = bills;
        contactDirectory.push(...contacts);
        accountDirectory = accounts;
        setupInteractions();
        await reloadTransactions();
        document.getElementById('sign-out').addEventListener('click', signOut);
        document.getElementById('demo-banner').classList.toggle('hidden', !account.demo);
        switchScreen('home');
      } catch (error) {
        console.error('Could not open the local workspace', error);
        account = null;
        setupSignIn();
        document.getElementById('login-form').classList.remove('hidden');
        document.getElementById('login-status').textContent = 'Could not open the local workspace. Please sign in again.';
      }
    }

    document.addEventListener('DOMContentLoaded', startApp);

Object.assign(window, { switchScreen, handleAndroidBack, showToast, saveCompanyName, filterContactMetric });
