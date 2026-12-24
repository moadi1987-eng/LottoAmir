'use strict';

const dashboard = document.querySelector('.dashboard');
dashboard.prepend(LottoPanels.actions('home', 'חלוניות הבית'));
for (const name of ['draw-hero', 'tickets', 'learner']) {
    const panel = dashboard.querySelector('.' + name);
    LottoPanels.attach(panel, 'home:' + name, panel.querySelector('h1,h2'));
}

// Home only renders presentation data; it never opens the store or writes a ticket.
function renderDashboard(snapshot = {}) {
    const { status, latest, learner, pins = [] } = snapshot;
    const messages = {
        manual: 'קובץ ידני פעיל · תוצאות האתר וסכומי הזכייה אינם מוצגים',
        staged: 'קובץ האתר נטען. הפעילו את הניתוח לעדכון התוצאות.',
        unavailable: 'נתוני האתר לא זמינים כרגע',
        loading: 'טוען את נתוני האתר…'
    };
    const date = value => value.split('-').reverse().join('/');
    const meta = document.getElementById('drawMeta');
    meta.textContent = latest ? '#' + latest.drawNumber + '  ·  ' + date(latest.date) : messages[status || 'loading'];
    meta.classList.toggle('notice', status === 'manual' || status === 'unavailable');
    const balls = document.getElementById('drawBalls');
    balls.replaceChildren();
    if (latest) {
        for (const [index, number] of [...latest.numbers, latest.strong].entries()) {
            const ball = document.createElement('span');
            ball.dataset.ball = index === 6 ? 'strong' : 'regular';
            if (index === 6) {
                ball.setAttribute('role', 'img');
                ball.setAttribute('aria-label', 'מספר חזק ' + number);
            }
            ball.textContent = number;
            balls.append(ball);
        }
    } else if (status && status !== 'loading') {
        const action = document.createElement('button');
        action.textContent = 'לניהול הנתונים ←';
        action.onclick = () => setActiveSection('analyzer');
        balls.append(action);
    }

    function append(parent, tag, text, style = '') {
        const element = document.createElement(tag);
        element.className = style;
        element.textContent = text;
        parent.append(element);
        return element;
    }
    function amount(parent, value, fallback) {
        const known = Number.isSafeInteger(value) && value >= 0;
        const field = append(parent, 'bdi', known ? '₪' + value.toLocaleString('he-IL') : fallback,
            known && value > 0 ? 'prize-won' : '');
        if (known) field.dir = 'ltr';
        field.dataset.amount = '';
    }

    const list = document.getElementById('homePins');
    list.replaceChildren();
    if (!pins.length) {
        append(list, 'h3', 'עדיין אין טפסים מקובעים');
        append(list, 'p', 'בחרו טופס וקבעו אותו בעזרת PIN. אחרי ההגרלה הבאה יופיעו כאן סכום הזכייה ושיעור הפגיעות.');
    } else {
        const header = append(list, 'div', '', 'ticket-row ticket-labels');
        for (const label of ['טופס', 'זכייה אחרונה', '3 פגיעות ומעלה']) append(header, 'span', label);
        for (const pin of pins) {
            const row = append(list, 'div', '', 'ticket-row');
            row.dataset.ticket = pin.key;
            const label = append(row, 'div', pin.name + ' · ' + pin.mode);
            if (pin.manual) append(label, 'small', 'ידני, לא מאומת', 'notice');
            const fallback = { pending: 'ממתין', loading: 'טוען…', 'unknown-anchor': 'עוגן חסר' };
            amount(row, pin.amount, fallback[pin.status] || 'לא זמין');
            const rate = append(row, 'bdi', pin.count ? Number((100 * pin.successes / pin.count).toFixed(1)) + '%' : '—');
            rate.dir = 'ltr';
            if (pin.count) append(rate, 'small', pin.successes + ' / ' + pin.count);
        }
        append(list, 'p', 'שיעור ההגרלות מאז הקיבוע שבהן לפחות שורה אחת פגעה ב־3 מספרים רגילים ומעלה.');
    }

    const panel = document.querySelector('[data-learner]');
    panel.replaceChildren();
    if (!learner) {
        append(panel, 'h3', latest ? 'טרם נוצר טופס לומד' : 'ממתין לנתוני האתר');
        append(panel, 'p', 'מעקב נפרד אחרי טופס וירטואלי שמתעדכן בכל הגרלה. הטופס נשמר בדפדפן הזה.');
        return;
    }
    const labels = { paused: 'יצירת טפסים מושהית', active: 'מעקב פעיל', conflict: 'סתירה בנתוני ההגרלות · לא מוצגת זכייה',
        loading: 'טוען את נתוני הטופס…', readonly: 'נתוני הטופס לקריאה בלבד', unavailable: 'נתוני הטופס לא זמינים כרגע' };
    append(panel, 'p', labels[learner.status], learner.status === 'active' ? '' : 'notice');
    if (learner.target) {
        append(panel, 'h3', 'הגרלה #' + learner.target + ' · ' + date(learner.date));
        amount(panel, learner.amount, learner.prizeStatus === 'pending' ? 'ממתין לנתוני פרסים' : 'נתוני פרסים לא זמינים');
        if (learner.kind !== 'eligible') append(panel, 'p', learner.kind === 'same-day-or-late'
            ? 'באותו יום או מאוחר · לא נכלל' : 'לא נכלל בחישוב', 'notice');
    }
    if (learner.next) append(panel, 'p', 'ממתין להגרלה #' + learner.next);
}
