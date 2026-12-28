// ===== 目標清單 =====
var TARGETS = [
    { date: "2025-05-06", name: "「輕度抑郁」", secret: true },
    { date: "2025-07-08", name: "第一次自殘", secret: true },
    { date: "2026-06-28", name: "「轉折點」", secret: true },
    { date: "2026-07-15", name: "「迴光返照」", secret: true },
    { date: "2026-09-22", name: "「新生」", secret: true },
    { date: "2026-12-19", name: "「陣痛」", secret: true },
    { date: "2027-01-01", name: "2027" },
    { date: "2028-03-16", name: "語学学校卒業" },
    { date: "2028-07-21", name: "「治療」", secret: true },
    { date: "2032-03-25", name: "大学卒業" },
    { date: "2032-03-27", name: "真正的「新生」", secret: true },
];

// ===== 隱藏模式 =====
var secretMode = false;
var DEFAULT_NAME =
    "<ruby>Terry <rt>テリー</rt></ruby> <ruby>Weng<rt>オウ</rt></ruby>";
var SECRET_NAME =
    "<ruby>天音<rt>あまね</rt>　</ruby> <ruby>千穹<rt>ちそら</rt></ruby>";
var DEFAULT_BIO = "Small White・He/Him";
var SECRET_BIO = "Small White・She/Her";

// ===== 時間格式化 =====
var timeFmt = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour12: false,
    hour: "2-digit", minute: "2-digit", second: "2-digit"
});
var dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" });
var lastCountdownState = null;

// ===== 計算距離目標的天數 =====
function daysUntil(dateStr, today) {
    var t = dateStr.split("-");
    return Math.round(
        (Date.UTC(+t[0], +t[1] - 1, +t[2]) -
         Date.UTC(+today[0], +today[1] - 1, +today[2])) / 86400000
    );
}

// ===== 更新時鐘 =====
function updateClock(animate) {
    var now = new Date();
    document.getElementById("tokyo-time").textContent = timeFmt.format(now);

    var today = dateFmt.format(now).split("-");
    var state = today.join("-") + ":" + secretMode;
    if (state === lastCountdownState) return;
    var playAnimation = lastCountdownState === null || animate === true;
    lastCountdownState = state;
    var countdown = document.getElementById("countdown");
    var rows = TARGETS.filter(function (t) {
        return secretMode || !t.secret;
    }).map(function (t, index) {
        var days = daysUntil(t.date, today);
        var row = document.createElement("div");
        row.className = "countdown-row" + (playAnimation ? " countdown-enter" : "");
        row.tabIndex = 0;
        if (playAnimation) row.style.setProperty("--countdown-delay", (index * 120) + "ms");
        if (days === 0) {
            row.append(document.createTextNode(t.name + " 就是今天！"));
        } else {
            var number = document.createElement("strong");
            number.textContent = Math.abs(days);
            row.append(document.createTextNode(days > 0 ? "距離 " + t.name + " 還有 " : t.name + " 已過 "),
                number, document.createTextNode(" 天"));
        }
        var date = document.createElement("span");
        date.className = "countdown-date";
        date.textContent = t.date;
        row.append(date);
        return row;
    });
    countdown.replaceChildren.apply(countdown, rows);
}

// ===== 切換隱藏模式 =====
document.getElementById("secret-toggle").addEventListener("click", function () {
    secretMode = !secretMode;
    document.getElementById("profile-name").innerHTML =
        secretMode ? SECRET_NAME : DEFAULT_NAME;
    document.getElementById("profile-bio").innerHTML =
        secretMode ? SECRET_BIO : DEFAULT_BIO;
    document.getElementById("name-divider").classList.toggle("trans", secretMode);
    document.getElementById("footer-divider").classList.toggle("trans", secretMode);
    document.getElementById("banner-progress").classList.toggle("trans", secretMode);
    updateClock(true);
    document.dispatchEvent(new Event("secret-mode-change"));
});

updateClock();
setInterval(updateClock, 1000);
