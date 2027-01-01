const { Plugin, ItemView, Notice, TFile } = require("obsidian");
const VIEW_TYPE_TIME_BANK = "time-bank-tracker-view";
const DEFAULT_DATA = {
    dailyRecords: {},
    bankState: { netBondBalanceTU: 0, graceTokens: {} }
};

class TimeBankView extends ItemView {
    constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
    getViewType() { return VIEW_TYPE_TIME_BANK; }
    getDisplayText() { return "時間央行 & 戰力歷史庫"; }
    getIcon() { return "landmark"; }
    async onOpen() { this.render(); }
    async onClose() {}

    render() {
        const container = this.contentEl;
        container.empty();
        container.addClass("tb-container");

        const data = this.plugin.data;
        const todayStr = this.plugin.getTodayDateStr();
        const monthStr = todayStr.slice(0, 7);
        const usedGrace = data.bankState.graceTokens[monthStr] || 0;
        const remainGrace = Math.max(0, 2 - usedGrace);
        const netTU = Number(data.bankState.netBondBalanceTU || 0);

        const header = container.createDiv({ cls: "tb-header" });
        header.createEl("strong", { text: "🏦 時間央行 & 戰力總帳" });
        const syncBtn = header.createEl("button", { text: "🔄 同步今日筆記" });
        syncBtn.onclick = async () => { await this.plugin.syncCurrentOrTodayNote(true); this.render(); };

        const bankCard = container.createDiv({ cls: "tb-card" });
        bankCard.createEl("div", { text: "AI MED 跨期帳戶狀態（每日基準 3.5 TU）" }).style.fontWeight = "600";
        const statusDiv = bankCard.createDiv();
        statusDiv.style.marginTop = "4px";
        if (netTU < 0) {
            statusDiv.createEl("span", { cls: "tb-badge-debt", text: "🔒 負債狀態（欠 " + Math.abs(netTU).toFixed(1) + " TU，還清前禁用娛樂）" });
        } else if (netTU > 0) {
            statusDiv.createEl("span", { cls: "tb-badge-ok", text: "🟢 紅利開局（持有 +" + netTU.toFixed(1) + " TU 折價債券）" });
        } else {
            statusDiv.createEl("span", { text: "⚪ 收支平衡（0.0 TU）" });
        }

        const grid = bankCard.createDiv({ cls: "tb-grid" });
        const b1 = grid.createDiv({ cls: "tb-stat-box" });
        b1.createDiv({ cls: "tb-stat-val", text: (netTU >= 0 ? "+" : "") + netTU.toFixed(1) + " TU" });
        b1.createDiv({ cls: "tb-stat-lbl", text: "淨債券/負債餘額" });

        const b2 = grid.createDiv({ cls: "tb-stat-box" });
        b2.createDiv({ cls: "tb-stat-val", text: remainGrace + " / 2" });
        b2.createDiv({ cls: "tb-stat-lbl", text: "本月免息展期券" });

        const btnRow = bankCard.createDiv({ cls: "tb-btn-row" });
        const addBtn = (lbl, fn) => { const b = btnRow.createEl("button", { text: lbl }); b.onclick = fn; };
        addBtn("+0.5 TU (PE)", async () => { await this.plugin.adjustBond(0.5, "提前 PE"); this.render(); });
        addBtn("+1.0 TU (ECG)", async () => { await this.plugin.adjustBond(1.0, "提前 ECG"); this.render(); });
        addBtn("+2.0 TU (Hx)", async () => { await this.plugin.adjustBond(2.0, "提前 Hx/Viva"); this.render(); });
        addBtn("🛡️ 動用展期券", async () => { await this.plugin.useGraceToken(); this.render(); });
        addBtn("📄 匯出總帳", async () => { await this.plugin.exportHistoryMarkdown(); });

        const histCard = container.createDiv({ cls: "tb-card" });
        const dates = Object.keys(data.dailyRecords).sort().reverse();
        histCard.createEl("div", { text: "📅 歷史戰績與 TU 紀錄（共 " + dates.length + " 天）" }).style.fontWeight = "600";

        if (dates.length === 0) {
            histCard.createEl("p", { text: "尚無紀錄，請點擊上方「同步今日筆記」。" });
            return;
        }

        const table = histCard.createEl("table", { cls: "tb-table" });
        const hr = table.createEl("thead").createEl("tr");
        new Array("日期", "評級", "XP", "進度", "今日TU", "淨TU").forEach(h => hr.createEl("th", { text: h }));

        const tbody = table.createEl("tbody");
        dates.slice(0, 60).forEach(d => {
            const r = data.dailyRecords[d];
            const tr = tbody.createEl("tr");
            tr.createEl("td", { text: d.slice(5) });
            tr.createEl("td", { text: "【" + r.rank + "】" });
            tr.createEl("td", { text: String(r.totalXP) });
            tr.createEl("td", { text: r.globalPct + "%" });
            tr.createEl("td", { text: r.todayTU + "/" + r.targetTU });
            const netCell = tr.createEl("td", { text: (r.netDelta >= 0 ? "+" : "") + Number(r.netDelta).toFixed(1) });
            netCell.addClass(r.netDelta < 0 ? "tb-badge-debt" : "tb-badge-ok");
        });
    }
}
class TimeBankTrackerPlugin extends Plugin {
    async onload() {
        const loaded = await this.loadData();
        this.data = {
            dailyRecords: (loaded && loaded.dailyRecords) ? loaded.dailyRecords : {},
            bankState: Object.assign({}, DEFAULT_DATA.bankState, (loaded && loaded.bankState) ? loaded.bankState : {}),
            settings: (loaded && loaded.settings) ? loaded.settings : undefined
        };
        this.registerView(VIEW_TYPE_TIME_BANK, (leaf) => new TimeBankView(leaf, this));
        this.addRibbonIcon("landmark", "開啟時間央行 & 戰力歷史庫", () => { this.activateView(); });
        this.addCommand({
            id: "sync-today-time-bank",
            name: "結算並儲存今日戰力評級與 TU 進度",
            callback: async () => { await this.syncCurrentOrTodayNote(true); }
        });
        this.addCommand({
            id: "export-time-bank-history",
            name: "匯出全歷史時間央行與戰力報表筆記",
            callback: async () => { await this.exportHistoryMarkdown(); }
        });
        this.registerEvent(
            this.app.metadataCache.on("changed", async (file) => {
                if (/^\d{4}-\d{2}-\d{2}$/.test(file.basename)) {
                    await this.parseAndSaveFile(file, false);
                }
            })
        );
    }

    async activateView() {
        const { workspace } = this.app;
        const leaves = workspace.getLeavesOfType(VIEW_TYPE_TIME_BANK);
        let leaf = leaves.length > 0 ? leaves.at(0) : null;
        if (!leaf) {
            leaf = workspace.getRightLeaf(false);
            await leaf.setViewState({ type: VIEW_TYPE_TIME_BANK, active: true });
        }
        workspace.revealLeaf(leaf);
    }

    getTodayDateStr() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, "0");
        const d = String(now.getDate()).padStart(2, "0");
        return y + "-" + m + "-" + d;
    }

    async adjustBond(deltaTU, reason) {
        const todayStr = this.getTodayDateStr();
        this.data.bankState.netBondBalanceTU = Number((this.data.bankState.netBondBalanceTU + deltaTU).toFixed(2));
        if (this.data.dailyRecords[todayStr]) {
            const rec = this.data.dailyRecords[todayStr];
            rec.bonusTU = Number(((rec.bonusTU || 0) + deltaTU).toFixed(2));
            rec.netDelta = Number((rec.todayTU - rec.targetTU + rec.bonusTU).toFixed(2));
        }
        await this.saveData(this.data);
        new Notice("🏦 已登記 " + (deltaTU > 0 ? "+" : "") + deltaTU + " TU（" + reason + "）");
    }

    async useGraceToken() {
        const todayStr = this.getTodayDateStr();
        const monthStr = todayStr.slice(0, 7);
        const used = this.data.bankState.graceTokens[monthStr] || 0;
        if (used >= 2) { new Notice("⚠️ 本月 2 張免息展期券已用完！"); return; }
        this.data.bankState.graceTokens[monthStr] = used + 1;
        if (this.data.dailyRecords[todayStr]) {
            const rec = this.data.dailyRecords[todayStr];
            const oldDelta = rec.netDelta || 0;
            rec.graceUsed = true;
            rec.netDelta = Number((rec.bonusTU || 0).toFixed(2));
            this.data.bankState.netBondBalanceTU = Number((this.data.bankState.netBondBalanceTU + (rec.netDelta - oldDelta)).toFixed(2));
        }
        await this.saveData(this.data);
        new Notice("🛡️ 已動用免息展期券（剩餘 " + (2 - (used + 1)) + " / 2 張）");
    }
    async syncCurrentOrTodayNote(showNotice) {
        let file = this.app.workspace.getActiveFile();
        if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(file.basename)) {
            const todayStr = this.getTodayDateStr();
            file = this.app.vault.getMarkdownFiles().find(f => f.basename === todayStr);
        }
        if (!file) {
            if (showNotice) new Notice("⚠️ 找不到今日（YYYY-MM-DD）筆記。");
            return;
        }
        await this.parseAndSaveFile(file, showNotice);
    }

    async parseAndSaveFile(file, showNotice) {
        const dateStr = file.basename;
        const cache = this.app.metadataCache.getFileCache(file);
        const content = await this.app.vault.read(file);
        const lines = content.split("\n");
        const listItems = (cache && cache.listItems) ? cache.listItems : new Array();

        const tasks = listItems
            .filter(item => item.task !== undefined)
            .map(item => ({
                completed: item.task !== " ",
                text: (lines.at(item.position.start.line) || "").replace(/^\s*[-*]\s*\S\S\S\s*/, "")
            }));

        const calcDim = (tag) => {
            const regex = new RegExp("(^|\\s)#" + tag + "(?=$|\\s)", "i");
            const matched = tasks.filter(t => regex.test(t.text));
            const done = matched.filter(t => t.completed).length;
            return { done, total: matched.length, pct: matched.length > 0 ? Math.round((done / matched.length) * 100) : 0 };
        };

        const intellect = calcDim("intellect");
        const health = calcDim("health");
        const mood = calcDim("mood");
        const mgmt = calcDim("mgmt");

        const checkPlanStatus = (text) => {
            const isPlanTask = text.includes("範圍：") || text.includes("目標：") || text.includes("時限：");
            if (!isPlanTask) return { isPlanTask: false, isCompletePlan: true };
            const hasAllFields = text.includes("範圍：") && text.includes("目標：") && text.includes("時限：");
            const hasEmptyBrackets = /（\s*）|\(\s*\)/.test(text);
            return { isPlanTask: true, isCompletePlan: hasAllFields && !hasEmptyBrackets };
        };

        let totalXP = 0, sleepTaskExists = false, sleepTaskDone = false, exerciseTaskExists = false, exerciseTaskDone = false;
        let unplanCount = 0, metaToolCount = 0;
        const dayObj = new Date(dateStr + "T00:00:00");
        const isSaturday = dayObj.getDay() === 6;
        const isSunday = dayObj.getDay() === 0;
        let todayTU = 0, ecgDone = false, hxDone = false, peDone = false;

        tasks.forEach(t => {
            const raw = t.text || "";
            const text = raw.toLowerCase();
            const isSleep = text.includes("23:30") && text.includes("關燈");
            if (isSleep) { sleepTaskExists = true; if (t.completed) sleepTaskDone = true; }
            const isExercise = text.includes("運動");
            if (isExercise) { exerciseTaskExists = true; if (t.completed) exerciseTaskDone = true; }

            if (t.completed) {
                if (raw.includes("【ECG") || (text.includes("ecg") && text.includes("imaging"))) ecgDone = true;
                if (raw.includes("【Hx") || (text.includes("quadrant 1") && text.includes("viva"))) hxDone = true;
                if (raw.includes("【PE") || text.includes("pe skill")) peDone = true;

                if (isSleep) totalXP += 50;
                else if (isExercise) totalXP += 40;
                else {
                    let baseXP = 15;
                    if (new Array("全新醫學講義", "錯題", "qbank", "ecg", "imaging", "quadrant", "pe", "hx", "viva", "osce", "ddx").some(k => text.includes(k))) baseXP = 30;
                    else if (new Array("洗臉", "寫下今日", "寫下今天", "#微任務").some(k => text.includes(k))) baseXP = 5;
                    const planInfo = checkPlanStatus(text);
                    if (planInfo.isPlanTask && !planInfo.isCompletePlan) { unplanCount++; }
                    else {
                        const isMeta = new Array("插件", "plugin", "spaced repetition", "代碼", "src", "整理", "#meta").some(k => text.includes(k));
                        if (isMeta && !isSaturday) { metaToolCount++; if (metaToolCount === 1) totalXP += baseXP; }
                        else { totalXP += baseXP; }
                    }
                }
            }
        });

        if (ecgDone) todayTU += 1.0;
        if (hxDone) todayTU += 2.0;
        if (peDone) todayTU += 0.5;
        let baselineBreached = false;
        if (sleepTaskExists && !sleepTaskDone) { totalXP = Math.max(0, totalXP - 30); baselineBreached = true; }
        if (exerciseTaskExists && !exerciseTaskDone) { totalXP = Math.max(0, totalXP - 25); baselineBreached = true; }
        if (unplanCount > 0) totalXP = Math.max(0, totalXP - (unplanCount * 10));

        let weightedTotal = 0, weightedDone = 0;
        tasks.forEach(t => {
            const text = (t.text || "").toLowerCase();
            const isSleep = text.includes("23:30") && text.includes("關燈");
            const isExercise = text.includes("運動");
            const planInfo = checkPlanStatus(text);
            const w = isSleep ? 3 : isExercise ? 2 : 1;
            weightedTotal += w;
            if (t.completed && !(planInfo.isPlanTask && !planInfo.isCompletePlan)) weightedDone += w;
        });

        const globalPct = weightedTotal > 0 ? Math.round((weightedDone / weightedTotal) * 100) : 0;
        let rank = "荒";
        if (totalXP >= 300 && globalPct >= 85) rank = "天";
        else if (totalXP >= 240 && globalPct >= 75) rank = "地";
        else if (totalXP >= 190 && globalPct >= 65) rank = "玄";
        else if (totalXP >= 140 && globalPct >= 55) rank = "黃";
        else if (totalXP >= 100 && globalPct >= 45) rank = "宇";
        else if (totalXP >= 60 && globalPct >= 30) rank = "宙";
        else if (totalXP >= 30 && globalPct >= 15) rank = "洪";

        if (baselineBreached && new Array("天", "地", "玄").includes(rank)) rank = "黃";
        if (unplanCount > 0 && new Array("天", "地", "玄", "黃").includes(rank)) rank = "宇";

        const targetTU = isSunday ? 0 : 3.5;
        const prevRec = this.data.dailyRecords[dateStr] || { bonusTU: 0, graceUsed: false, netDelta: 0 };
        const netDelta = prevRec.graceUsed
            ? Number((prevRec.bonusTU || 0).toFixed(2))
            : Number((todayTU - targetTU + (prevRec.bonusTU || 0)).toFixed(2));

        const diffFromPrev = Number((netDelta - (prevRec.netDelta || 0)).toFixed(2));
        this.data.bankState.netBondBalanceTU = Number(((this.data.bankState.netBondBalanceTU || 0) + diffFromPrev).toFixed(2));

        this.data.dailyRecords[dateStr] = {
            date: dateStr, rank, totalXP, globalPct,
            tasksDone: tasks.filter(t => t.completed).length,
            tasksTotal: tasks.length,
            dimensions: { intellect, health, mood, mgmt },
            todayTU, targetTU,
            bonusTU: prevRec.bonusTU || 0,
            graceUsed: prevRec.graceUsed || false,
            netDelta,
            updatedAt: new Date().toISOString()
        };

        await this.saveData(this.data);
        const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_TIME_BANK);
        if (leaves.length > 0 && leaves.at(0).view && typeof leaves.at(0).view.render === "function") (typeof leaves.at(0).view?.render === "function" && leaves.at(0).view.render());
        if (showNotice) new Notice("✅ 已儲存 " + dateStr + "：RANK " + rank + " (" + totalXP + " XP)｜TU " + todayTU + "/" + targetTU);
    }

    async exportHistoryMarkdown() {
        const dates = Object.keys(this.data.dailyRecords).sort().reverse();
        const netTU = Number(this.data.bankState.netBondBalanceTU || 0);
        let md = "---\ntags:\n  - productivity\n  - dashboard\n---\n\n# 📊 時間央行與每日戰力歷史總帳\n\n";
        md += "- **累計記錄天數**：" + dates.length + " 天\n";
        md += "- **當前時間央行淨餘額**：" + (netTU >= 0 ? "+" : "") + netTU.toFixed(1) + " TU\n\n";
        md += "| 日期 | 戰力評級 | XP | 加權進度 | 今日完成 TU | 基準 TU | 提前債券 | 展期 | 當日淨 TU |\n";
        md += "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n";
        dates.forEach(d => {
            const r = this.data.dailyRecords[d];
            md += "| [[" + d + "]] | **" + r.rank + "** | " + r.totalXP + " | " + r.globalPct + "% | " + r.todayTU + " | " + r.targetTU + " | +" + (r.bonusTU || 0) + " | " + (r.graceUsed ? "🛡️" : "-") + " | " + (r.netDelta >= 0 ? "+" : "") + Number(r.netDelta).toFixed(1) + " |\n";
        });
        const folderPath = "02_Life_&_Logs";
        if (!this.app.vault.getAbstractFileByPath(folderPath)) {
            await this.app.vault.createFolder(folderPath);
        }
        const exportPath = folderPath + "/時間央行與戰力歷史總帳.md";
        const existing = this.app.vault.getAbstractFileByPath(exportPath);
        if (existing instanceof TFile) await this.app.vault.modify(existing, md);
        else await this.app.vault.create(exportPath, md);
        new Notice("📄 已匯出歷史總帳至：" + exportPath);
    }
}



// --- v1.2.0 全自動背景存檔 + 即時響應式看板引擎 ---
TimeBankTrackerPlugin.prototype.getGlobalStats = function() {
    const records = Object.values(this.data.dailyRecords || {});
    const totalDays = records.length;
    const totalXP = records.reduce((sum, r) => sum + (Number(r.totalXP) || 0), 0);
    const avgPct = totalDays > 0 ? Math.round(records.reduce((sum, r) => sum + (Number(r.globalPct) || 0), 0) / totalDays) : 0;
    const sortedDates = Object.keys(this.data.dailyRecords || {}).sort().reverse();
    let streak = 0;
    for (let i = 0; i < sortedDates.length; i++) {
        const rec = this.data.dailyRecords[sortedDates[i]];
        if (rec && (rec.rank !== "荒" || rec.globalPct >= 50)) streak++;
        else break;
    }
    return { totalDays, totalXP, avgPct, streak };
};

TimeBankTrackerPlugin.prototype.recalculateLedgerFromStartDate = async function(startDateStr) {
    if (startDateStr) this.data.bankState.tuStartDate = startDateStr;
    const epoch = this.data.bankState.tuStartDate || this.getTodayDateStr();
    this.data.bankState.tuStartDate = epoch;

    let totalBalance = 0;
    const dates = Object.keys(this.data.dailyRecords || {}).sort();
    dates.forEach(d => {
        const rec = this.data.dailyRecords[d];
        const isSunday = new Date(d + "T00:00:00").getDay() === 0;
        if (d < epoch) {
            rec.targetTU = 0;
            rec.netDelta = Number((rec.bonusTU || 0).toFixed(2));
        } else {
            rec.targetTU = isSunday ? 0 : 3.5;
            rec.netDelta = rec.graceUsed
                ? Number((rec.bonusTU || 0).toFixed(2))
                : Number(((rec.todayTU || 0) - rec.targetTU + (rec.bonusTU || 0)).toFixed(2));
        }
        totalBalance = Number((totalBalance + rec.netDelta).toFixed(2));
    });

    this.data.bankState.netBondBalanceTU = totalBalance;
    await this.saveData(this.data);
    this.refreshAllUI();
};

TimeBankTrackerPlugin.prototype.scanAllHistoricalNotes = async function(silent = false) {
    const files = this.app.vault.getMarkdownFiles().filter(f => /^\d{4}-\d{2}-\d{2}$/.test(f.basename));
    files.sort((a, b) => a.basename.localeCompare(b.basename));
    for (const f of files) {
        await this._rawParseFile(f);
    }
    await this.recalculateLedgerFromStartDate(this.data.bankState.tuStartDate || this.getTodayDateStr());
    if (!silent) new Notice("📚 已掃描並儲存全部 " + files.length + " 份歷史每日筆記！");
};
TimeBankTrackerPlugin.prototype._rawParseFile = TimeBankTrackerPlugin.prototype.parseAndSaveFile;
TimeBankTrackerPlugin.prototype.parseAndSaveFile = async function(file, showNotice) {
    await this._rawParseFile(file, false);
    await this.recalculateLedgerFromStartDate(this.data.bankState.tuStartDate || this.getTodayDateStr());
    if (showNotice) {
        const r = this.data.dailyRecords[file.basename];
        if (r) new Notice("✅ 已儲存 " + file.basename + "：RANK " + r.rank + " (" + r.totalXP + " XP)｜TU " + r.todayTU + "/" + r.targetTU);
    }
};

TimeBankTrackerPlugin.prototype.refreshAllUI = function() {
    if (this.statusBarEl) {
        const todayStr = this.getTodayDateStr();
        const r = this.data.dailyRecords[todayStr];
        const netTU = Number(this.data.bankState.netBondBalanceTU || 0);
        const g = this.getGlobalStats();
        const rankStr = r ? ("⚔️ " + r.rank + " (" + r.totalXP + "XP) | ") : "";
        this.statusBarEl.setText(rankStr + "🏦 " + (netTU >= 0 ? "+" : "") + netTU.toFixed(1) + " TU | 🏆 總" + g.totalXP + "XP");
    }
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_TIME_BANK);
    if (leaves.length > 0 && leaves.at(0).view && typeof leaves.at(0).view.render === "function") (typeof leaves.at(0).view?.render === "function" && leaves.at(0).view.render());

    if (this.inlineWidgets) {
        for (const [el, dateStr] of this.inlineWidgets.entries()) {
            if (!el.isConnected) {
                this.inlineWidgets.delete(el);
            } else {
                this.renderInlineDashboard(el, dateStr);
            }
        }
    }
};

const _origOnloadV120 = TimeBankTrackerPlugin.prototype.onload;
TimeBankTrackerPlugin.prototype.onload = async function() {
    await _origOnloadV120.call(this);
    this.inlineWidgets = new Map();
    this.debounceTimers = new Map();
    this.statusBarEl = this.addStatusBarItem();

    this.addCommand({
        id: "scan-all-daily-notes",
        name: "一鍵掃描並匯入所有歷史每日筆記 (YYYY-MM-DD)",
        callback: async () => { await this.scanAllHistoricalNotes(false); }
    });

    this.registerMarkdownCodeBlockProcessor("time-bank", async (source, el, ctx) => {
        const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
        const dateStr = (file && /^\d{4}-\d{2}-\d{2}$/.test(file.basename)) ? file.basename : this.getTodayDateStr();
        this.inlineWidgets.set(el, dateStr);
        if (file && /^\d{4}-\d{2}-\d{2}$/.test(file.basename)) {
            await this.parseAndSaveFile(file, false);
        } else {
            this.renderInlineDashboard(el, dateStr);
        }
    });

    const scheduleSync = (file) => {
        if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(file.basename)) return;
        const key = file.path;
        if (this.debounceTimers.has(key)) clearTimeout(this.debounceTimers.get(key));
        this.debounceTimers.set(key, setTimeout(async () => {
            this.debounceTimers.delete(key);
            await this.parseAndSaveFile(file, false);
        }, 250));
    };

    this.registerEvent(this.app.vault.on("modify", scheduleSync));
    this.registerEvent(this.app.vault.on("create", (file) => {
        if (this.app.workspace.layoutReady) scheduleSync(file);
    }));
    this.registerEvent(this.app.vault.on("delete", async (file) => {
        if (file && /^\d{4}-\d{2}-\d{2}$/.test(file.basename) && this.data.dailyRecords[file.basename]) {
            delete this.data.dailyRecords[file.basename];
            await this.recalculateLedgerFromStartDate();
        }
    }));
    this.registerEvent(this.app.vault.on("rename", async (file, oldPath) => {
        const oldBase = oldPath.split("/").pop().replace(/\.md$/, "");
        if (/^\d{4}-\d{2}-\d{2}$/.test(oldBase) && this.data.dailyRecords[oldBase]) {
            delete this.data.dailyRecords[oldBase];
        }
        scheduleSync(file);
    }));

    this.app.workspace.onLayoutReady(async () => {
        if (Object.keys(this.data.dailyRecords || {}).length === 0) {
            await this.scanAllHistoricalNotes(true);
        } else {
            await this.syncCurrentOrTodayNote(false);
            await this.recalculateLedgerFromStartDate();
        }
    });
};

TimeBankTrackerPlugin.prototype.renderInlineDashboard = function(el, dateStr) {
    const openStates = Array.from(el.querySelectorAll("details")).map(d => d.open);
    el.empty();
    const card = el.createDiv({ cls: "tb-card" });
    const r = this.data.dailyRecords[dateStr];
    const netTU = Number(this.data.bankState.netBondBalanceTU || 0);
    const g = this.getGlobalStats();
    const monthStr = dateStr.slice(0, 7);
    const remainGrace = Math.max(0, 2 - (this.data.bankState.graceTokens[monthStr] || 0));

    const top = card.createDiv({ cls: "tb-header" });
    const rankText = r ? ("⚔️ 當日評級：【" + r.rank + "】 (" + r.totalXP + " XP｜" + r.globalPct + "%)") : "⚔️ 尚未掃描當日任務";
    top.createEl("strong", { text: rankText });
    top.createEl("span", {
        cls: netTU < 0 ? "tb-badge-debt" : "tb-badge-ok",
        text: (netTU < 0 ? "🔒 負債 " : "🏦 淨餘額 ") + (netTU >= 0 ? "+" : "") + netTU.toFixed(1) + " TU"
    });

    const grid = card.createDiv({ cls: "tb-grid-4" });
    const addBox = (val, lbl) => {
        const b = grid.createDiv({ cls: "tb-stat-box" });
        b.createDiv({ cls: "tb-stat-val", text: val });
        b.createDiv({ cls: "tb-stat-lbl", text: lbl });
    };
    addBox(r ? (r.todayTU + "/" + r.targetTU + " TU") : "0/3.5 TU", "今日 AI MED");
    addBox(g.totalXP + " XP", "累計總 XP (" + g.totalDays + "天)");
    addBox(g.streak + " 天", "連續達標 Streak");
    addBox(remainGrace + " / 2 張", "本月免息展期券");

    if (r && r.dimensions) {
        const dimRow = card.createDiv({ cls: "tb-dim-row" });
        dimRow.setText(
            "📊 四維進度：智力 " + r.dimensions.intellect.pct + "% · 健康 " + r.dimensions.health.pct +
            "% · 心情 " + r.dimensions.mood.pct + "% · 規劃 " + r.dimensions.mgmt.pct + "% ｜ 歷史均完成率 " + g.avgPct + "%"
        );
    }

    const detBank = card.createEl("details", { cls: "tb-details" });
    if (openStates[0]) detBank.open = true;
    detBank.createEl("summary", { text: "🏦 展開：購買明日折價債券 / 動用展期券 / 掃描舊筆記" });
    const btnRow = detBank.createDiv({ cls: "tb-btn-row" });
    const mkBtn = (txt, fn) => { const b = btnRow.createEl("button", { text: txt }); b.onclick = async () => { await fn(); this.refreshAllUI(); }; };
    mkBtn("+0.5 TU 債券 (PE)", () => this.adjustBond(0.5, "提前 PE"));
    mkBtn("+1.0 TU 債券 (ECG)", () => this.adjustBond(1.0, "提前 ECG"));
    mkBtn("+2.0 TU 債券 (Hx)", () => this.adjustBond(2.0, "提前 Hx/Viva"));
    mkBtn("🛡️ 動用展期券", () => this.useGraceToken());
    mkBtn("📚 掃描全部舊筆記", () => this.scanAllHistoricalNotes(false));
    mkBtn("📄 匯出總帳筆記", () => this.exportHistoryMarkdown());
    mkBtn("⚖️ 設今日為TU起算日", () => this.recalculateLedgerFromStartDate(this.getTodayDateStr()));

    const detHist = card.createEl("details", { cls: "tb-details" });
    if (openStates[1]) detHist.open = true;
    const dates = Object.keys(this.data.dailyRecords || {}).sort().reverse();
    detHist.createEl("summary", { text: "📅 展開：歷史戰績與 TU 帳本明細（已存 " + dates.length + " 天）" });
    if (dates.length > 0) {
        const tbl = detHist.createEl("table", { cls: "tb-table" });
        const hr = tbl.createEl("thead").createEl("tr");
        new Array("日期", "評級", "XP", "進度", "今日TU", "淨TU").forEach(h => hr.createEl("th", { text: h }));
        const tb = tbl.createEl("tbody");
        dates.slice(0, 30).forEach(d => {
            const rec = this.data.dailyRecords[d];
            const tr = tb.createEl("tr");
            tr.createEl("td", { text: d });
            tr.createEl("td", { text: "【" + rec.rank + "】" });
            tr.createEl("td", { text: String(rec.totalXP) });
            tr.createEl("td", { text: rec.globalPct + "%" });
            tr.createEl("td", { text: rec.todayTU + "/" + rec.targetTU });
            const nc = tr.createEl("td", { text: (rec.netDelta >= 0 ? "+" : "") + Number(rec.netDelta).toFixed(1) });
            nc.addClass(rec.netDelta < 0 ? "tb-badge-debt" : "tb-badge-ok");
        });
    }
};


// --- v1.3.0 升級：支持多條累加、x2 倍率、補昨天還債自動抵銷 ---
const _origRawParseV130 = TimeBankTrackerPlugin.prototype._rawParseFile;
TimeBankTrackerPlugin.prototype._rawParseFile = async function(file, showNotice) {
    await _origRawParseV130.call(this, file, false);
    const dateStr = file.basename;
    const content = await this.app.vault.read(file);
    const lines = content.split("\n");

    let calcTU = 0;
    lines.forEach(line => {
        // 匹配已打勾的任務行: - [x] 或 * [X]
        if (/^\s*[-*]\s*\[[xX]\]/.test(line)) {
            const lower = line.toLowerCase();
            // 支援 x2 / ×2 / *2 倍率寫法
            const multMatch = lower.match(/[x×\*]\s*([2-9])/);
            const mult = multMatch ? parseInt(multMatch[1], 10) : 1;

            if (line.includes("【ECG") || (lower.includes("ecg") && lower.includes("imaging"))) {
                calcTU += 1.0 * mult;
            } else if (line.includes("【Hx") || (lower.includes("quadrant") && lower.includes("viva"))) {
                calcTU += 2.0 * mult;
            } else if (line.includes("【PE") || lower.includes("pe skill")) {
                calcTU += 0.5 * mult;
            }
        }
    });

    if (this.data.dailyRecords[dateStr]) {
        this.data.dailyRecords[dateStr].todayTU = Number((calcTU + (this.data.dailyRecords[dateStr].srTU || 0)).toFixed(2));
    }
};



// --- v1.4.0 極簡版：移除冗餘手動按鈕，折疊區二合一（僅留展期券與起算日） ---
TimeBankTrackerPlugin.prototype.renderInlineDashboard = function(el, dateStr) {
    const wasOpen = el.querySelector("details")?.open || false;
    el.empty();
    const card = el.createDiv({ cls: "tb-card" });
    const r = this.data.dailyRecords[dateStr];
    const netTU = Number(this.data.bankState.netBondBalanceTU || 0);
    const g = this.getGlobalStats();
    const monthStr = dateStr.slice(0, 7);
    const remainGrace = Math.max(0, 2 - (this.data.bankState.graceTokens[monthStr] || 0));

    // 1. 頂部狀態列
    const top = card.createDiv({ cls: "tb-header" });
    const rankText = r ? ("⚔️ 【" + r.rank + "】 " + r.totalXP + " XP (" + r.globalPct + "%)") : "⚔️ 尚未掃描";
    top.createEl("strong", { text: rankText });
    top.createEl("span", {
        cls: netTU < 0 ? "tb-badge-debt" : "tb-badge-ok",
        text: (netTU < 0 ? "🔒 負債 " : "🏦 淨餘額 ") + (netTU >= 0 ? "+" : "") + netTU.toFixed(1) + " TU"
    });

    // 2. 四宮格核心數據
    const grid = card.createDiv({ cls: "tb-grid-4" });
    const addBox = (val, lbl) => {
        const b = grid.createDiv({ cls: "tb-stat-box" });
        b.createDiv({ cls: "tb-stat-val", text: val });
        b.createDiv({ cls: "tb-stat-lbl", text: lbl });
    };
    addBox(r ? (r.todayTU + "/" + r.targetTU + " TU") : "0/3.5 TU", "今日 AI MED");
    addBox(g.totalXP + " XP", "總 XP (" + g.totalDays + "天)");
    addBox(g.streak + " 天", "連續達標");
    addBox(remainGrace + " / 2 張", "本月展期券");

    if (r && r.dimensions) {
        const dimRow = card.createDiv({ cls: "tb-dim-row" });
        dimRow.setText(
            "智力 " + r.dimensions.intellect.pct + "% · 健康 " + r.dimensions.health.pct +
            "% · 心情 " + r.dimensions.mood.pct + "% · 規劃 " + r.dimensions.mgmt.pct + "% ｜ 均完成率 " + g.avgPct + "%"
        );
    }

    // 3. 單一精簡折疊區（僅 2 顆核心按鈕 + 歷史戰績表）
    const det = card.createEl("details", { cls: "tb-details" });
    if (wasOpen) det.open = true;
    const dates = Object.keys(this.data.dailyRecords || {}).sort().reverse();
    det.createEl("summary", { text: "📊 展開：歷史戰績 (" + dates.length + "天) 與風控操作" });

    const btnRow = det.createDiv({ cls: "tb-btn-row" });
    const btnGrace = btnRow.createEl("button", { text: "🛡️ 動用展期券 (" + remainGrace + "/2)" });
    btnGrace.onclick = async () => { await this.useGraceToken(); this.refreshAllUI(); };

    const btnEpoch = btnRow.createEl("button", { text: "⚖️ 設此日(" + dateStr.slice(5) + ")為起算日" });
    btnEpoch.onclick = async () => {
        await this.recalculateLedgerFromStartDate(dateStr);
        new Notice("⚖️ 已從 " + dateStr + " 起算 TU 帳本！");
    };

    if (dates.length > 0) {
        const tbl = det.createEl("table", { cls: "tb-table" });
        const hr = tbl.createEl("thead").createEl("tr");
        new Array("日期", "評級", "XP", "進度", "今日TU", "淨TU").forEach(h => hr.createEl("th", { text: h }));
        const tb = tbl.createEl("tbody");
        dates.slice(0, 30).forEach(d => {
            const rec = this.data.dailyRecords[d];
            const tr = tb.createEl("tr");
            tr.createEl("td", { text: d });
            tr.createEl("td", { text: "【" + rec.rank + "】" });
            tr.createEl("td", { text: String(rec.totalXP) });
            tr.createEl("td", { text: rec.globalPct + "%" });
            tr.createEl("td", { text: rec.todayTU + "/" + rec.targetTU });
            const nc = tr.createEl("td", { text: (rec.netDelta >= 0 ? "+" : "") + Number(rec.netDelta).toFixed(1) });
            nc.addClass(rec.netDelta < 0 ? "tb-badge-debt" : "tb-badge-ok");
        });
    }
};

// --- v1.5.0 自訂任務規則引擎與設定頁面 ---
const { PluginSettingTab, Setting } = require("obsidian");

const DEFAULT_TASK_RULES = [
    { keyword: "【ECG", tu: 1.0, label: "ECG / Imaging & Mx" },
    { keyword: "【Hx", tu: 2.0, label: "Hx & Viva 臨床思維" },
    { keyword: "【PE", tu: 0.5, label: "PE Skill 實操" }
];

TimeBankTrackerPlugin.prototype.ensureSettings = function() {
    if (!this.data.settings) {
        this.data.settings = {
            dailyTargetTU: 3.5,
            sundayTargetTU: 0,
            rules: JSON.parse(JSON.stringify(DEFAULT_TASK_RULES))
        };
    }
    if (!Array.isArray(this.data.settings.rules)) {
        this.data.settings.rules = JSON.parse(JSON.stringify(DEFAULT_TASK_RULES));
    }
};

// 覆寫解析邏輯：使用設定表動態匹配關鍵字與 TU，並將當日基準寫入快照
TimeBankTrackerPlugin.prototype._rawParseFile = async function(file, showNotice) {
    this.ensureSettings();
    const dateStr = file.basename;
    const cache = this.app.metadataCache.getFileCache(file);
    const content = await this.app.vault.read(file);
    const lines = content.split("\n");
    const listItems = (cache && cache.listItems) ? cache.listItems : new Array();

    const tasks = listItems
        .filter(item => item.task !== undefined)
        .map(item => ({
            completed: item.task !== " ",
            text: (lines.at(item.position.start.line) || "").replace(/^\s*[-*]\s*\S\S\S\s*/, "")
        }));

    const calcDim = (tag) => {
        const regex = new RegExp("(^|\\s)#" + tag + "(?=$|\\s)", "i");
        const matched = tasks.filter(t => regex.test(t.text));
        const done = matched.filter(t => t.completed).length;
        return { done, total: matched.length, pct: matched.length > 0 ? Math.round((done / matched.length) * 100) : 0 };
    };

    const intellect = calcDim("intellect");
    const health = calcDim("health");
    const mood = calcDim("mood");
    const mgmt = calcDim("mgmt");

    const checkPlanStatus = (text) => {
        const isPlanTask = text.includes("範圍：") || text.includes("目標：") || text.includes("時限：");
        if (!isPlanTask) return { isPlanTask: false, isCompletePlan: true };
        const hasAllFields = text.includes("範圍：") && text.includes("目標：") && text.includes("時限：");
        const hasEmptyBrackets = /（\s*）|\(\s*\)/.test(text);
        return { isPlanTask: true, isCompletePlan: hasAllFields && !hasEmptyBrackets };
    };

    let totalXP = 0, sleepTaskExists = false, sleepTaskDone = false, exerciseTaskExists = false, exerciseTaskDone = false;
    let unplanCount = 0, metaToolCount = 0;
    const dayObj = new Date(dateStr + "T00:00:00");
    const isSaturday = dayObj.getDay() === 6;
    const isSunday = dayObj.getDay() === 0;

    tasks.forEach(t => {
        const raw = t.text || "";
        const text = raw.toLowerCase();
        const isSleep = text.includes("23:30") && text.includes("關燈");
        if (isSleep) { sleepTaskExists = true; if (t.completed) sleepTaskDone = true; }
        const isExercise = text.includes("運動");
        if (isExercise) { exerciseTaskExists = true; if (t.completed) exerciseTaskDone = true; }

        if (t.completed) {
            if (isSleep) totalXP += 50;
            else if (isExercise) totalXP += 40;
            else {
                let baseXP = 15;
                if (new Array("全新醫學講義", "錯題", "qbank", "ecg", "imaging", "quadrant", "pe", "hx", "viva", "osce", "ddx").some(k => text.includes(k))) baseXP = 30;
                else if (new Array("洗臉", "寫下今日", "寫下今天", "#微任務").some(k => text.includes(k))) baseXP = 5;
                const planInfo = checkPlanStatus(text);
                if (planInfo.isPlanTask && !planInfo.isCompletePlan) { unplanCount++; }
                else {
                    const isMeta = new Array("插件", "plugin", "spaced repetition", "代碼", "src", "整理", "#meta").some(k => text.includes(k));
                    if (isMeta && !isSaturday) { metaToolCount++; if (metaToolCount === 1) totalXP += baseXP; }
                    else { totalXP += baseXP; }
                }
            }
        }
    });

    // 動態讀取設定表計算今日 TU（支援 x2 倍率與多條累加）
    let calcTU = 0;
    const rules = this.data.settings.rules;
    lines.forEach(line => {
        if (/^\s*[-*]\s*\[[xX]\]/.test(line)) {
            const lower = line.toLowerCase();
            const multMatch = lower.match(/[x×\*]\s*([2-9])/);
            const mult = multMatch ? parseInt(multMatch[1], 10) : 1;
            for (const rule of rules) {
                if (rule.keyword && line.includes(rule.keyword)) {
                    calcTU += Number(rule.tu || 0) * mult;
                    break;
                }
            }
        }
    });

    let baselineBreached = false;
    if (sleepTaskExists && !sleepTaskDone) { totalXP = Math.max(0, totalXP - 30); baselineBreached = true; }
    if (exerciseTaskExists && !exerciseTaskDone) { totalXP = Math.max(0, totalXP - 25); baselineBreached = true; }
    if (unplanCount > 0) totalXP = Math.max(0, totalXP - (unplanCount * 10));

    let weightedTotal = 0, weightedDone = 0;
    tasks.forEach(t => {
        const text = (t.text || "").toLowerCase();
        const isSleep = text.includes("23:30") && text.includes("關燈");
        const isExercise = text.includes("運動");
        const planInfo = checkPlanStatus(text);
        const w = isSleep ? 3 : isExercise ? 2 : 1;
        weightedTotal += w;
        if (t.completed && !(planInfo.isPlanTask && !planInfo.isCompletePlan)) weightedDone += w;
    });

    const globalPct = weightedTotal > 0 ? Math.round((weightedDone / weightedTotal) * 100) : 0;
    let rank = "荒";
    if (totalXP >= 300 && globalPct >= 85) rank = "天";
    else if (totalXP >= 240 && globalPct >= 75) rank = "地";
    else if (totalXP >= 190 && globalPct >= 65) rank = "玄";
    else if (totalXP >= 140 && globalPct >= 55) rank = "黃";
    else if (totalXP >= 100 && globalPct >= 45) rank = "宇";
    else if (totalXP >= 60 && globalPct >= 30) rank = "宙";
    else if (totalXP >= 30 && globalPct >= 15) rank = "洪";

    if (baselineBreached && new Array("天", "地", "玄").includes(rank)) rank = "黃";
    if (unplanCount > 0 && new Array("天", "地", "玄", "黃").includes(rank)) rank = "宇";

    const targetTU = isSunday ? Number(this.data.settings.sundayTargetTU || 0) : Number(this.data.settings.dailyTargetTU || 3.5);
    const prevRec = this.data.dailyRecords[dateStr] || { bonusTU: 0, graceUsed: false, netDelta: 0 };

    this.data.dailyRecords[dateStr] = {
        date: dateStr, rank, totalXP, globalPct,
        tasksDone: tasks.filter(t => t.completed).length,
        tasksTotal: tasks.length,
        dimensions: { intellect, health, mood, mgmt },
        todayTU: Number((calcTU + (prevRec.srTU || 0)).toFixed(2)), srTU: prevRec.srTU || 0, srCards: prevRec.srCards || 0,
        targetTU,
        bonusTU: prevRec.bonusTU || 0,
        graceUsed: prevRec.graceUsed || false,
        netDelta: prevRec.netDelta || 0,
        updatedAt: new Date().toISOString()
    };
};
// 帳本重算時保留每日歷史快照的 targetTU（不因日後修改基準而篡改歷史欠款）
TimeBankTrackerPlugin.prototype.recalculateLedgerFromStartDate = async function(startDateStr) {
    this.ensureSettings();
    if (startDateStr) this.data.bankState.tuStartDate = startDateStr;
    const epoch = this.data.bankState.tuStartDate || this.getTodayDateStr();
    this.data.bankState.tuStartDate = epoch;

    let totalBalance = 0;
    const dates = Object.keys(this.data.dailyRecords || {}).sort();
    dates.forEach(d => {
        const rec = this.data.dailyRecords[d];
        const isSunday = new Date(d + "T00:00:00").getDay() === 0;
        if (d < epoch) {
            rec.targetTU = 0;
            rec.netDelta = Number((rec.bonusTU || 0).toFixed(2));
        } else {
            if (rec.targetTU === undefined || rec.targetTU === null || (!isSunday && Number(rec.targetTU) === 0 && Number(this.data.settings.dailyTargetTU) > 0)) {
                rec.targetTU = isSunday ? Number(this.data.settings.sundayTargetTU ?? 0) : Number(this.data.settings.dailyTargetTU ?? 3.5);
            }
            rec.netDelta = rec.graceUsed
                ? Number((rec.bonusTU || 0).toFixed(2))
                : Number(((rec.todayTU || 0) - rec.targetTU + (rec.bonusTU || 0)).toFixed(2));
        }
        totalBalance = Number((totalBalance + rec.netDelta).toFixed(2));
    });

    this.data.bankState.netBondBalanceTU = totalBalance;
    await this.saveData(this.data);
    this.refreshAllUI();
};

class TimeBankSettingTab extends PluginSettingTab {
    constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
    display() {
        const { containerEl } = this;
        containerEl.empty();
        this.plugin.ensureSettings();

        containerEl.createEl("h2", { text: "🏦 時間央行任務與 TU 權重設定" });
        containerEl.createEl("p", { text: "修改規則只會影響「今日及未來」的筆記，已記錄的歷史天數會保留當時的快照數據，不會被篡改。" });

        new Setting(containerEl)
            .setName("平日每日基準 TU")
            .setDesc("週一至週六的每日目標額度（預設 3.5 TU）")
            .addText(t => t.setValue(String(this.plugin.data.settings.dailyTargetTU)).onChange(async (v) => {
                const num = parseFloat(v);
                if (!isNaN(num) && num >= 0) {
                    this.plugin.data.settings.dailyTargetTU = num;
                    await this.plugin.saveData(this.plugin.data);
                }
            }));

        new Setting(containerEl)
            .setName("週日清算日基準 TU")
            .setDesc("週日緩衝日的目標額度（預設 0 TU）")
            .addText(t => t.setValue(String(this.plugin.data.settings.sundayTargetTU)).onChange(async (v) => {
                const num = parseFloat(v);
                if (!isNaN(num) && num >= 0) {
                    this.plugin.data.settings.sundayTargetTU = num;
                    await this.plugin.saveData(this.plugin.data);
                }
            }));

        containerEl.createEl("h3", { text: "核心任務關鍵字與 TU 權重表" });

        this.plugin.data.settings.rules.forEach((rule, idx) => {
            new Setting(containerEl)
                .setName("任務 #" + (idx + 1))
                .setDesc("關鍵字匹配（區分大小寫）與對應 TU 價值")
                .addText(t => t.setPlaceholder("關鍵字如 【ECG").setValue(rule.keyword).onChange(async (v) => {
                    this.plugin.data.settings.rules[idx].keyword = v;
                    await this.plugin.saveData(this.plugin.data);
                }))
                .addText(t => t.setPlaceholder("TU 數值").setValue(String(rule.tu)).onChange(async (v) => {
                    const num = parseFloat(v);
                    if (!isNaN(num)) {
                        this.plugin.data.settings.rules[idx].tu = num;
                        await this.plugin.saveData(this.plugin.data);
                    }
                }))
                .addButton(b => b.setButtonText("刪除").setWarning().onClick(async () => {
                    this.plugin.data.settings.rules.splice(idx, 1);
                    await this.plugin.saveData(this.plugin.data);
                    this.display();
                }));
        });

        new Setting(containerEl)
            .addButton(b => b.setButtonText("➕ 新增一項核心任務規則").setCta().onClick(async () => {
                this.plugin.data.settings.rules.push({ keyword: "【新任務", tu: 1.0, label: "自訂任務" });
                await this.plugin.saveData(this.plugin.data);
                this.display();
            }))
            .addButton(b => b.setButtonText("🔄 立即套用至今日筆記").onClick(async () => {
                await this.plugin.syncCurrentOrTodayNote(true);
            }));
    }
}

const _origOnloadV150 = TimeBankTrackerPlugin.prototype.onload;
TimeBankTrackerPlugin.prototype.onload = async function() {
    await _origOnloadV150.call(this);
    this.ensureSettings();
    this.addSettingTab(new TimeBankSettingTab(this.app, this));
};


// --- v1.6.0 跨外掛連動：精準讀取 SR _dataManager.pluginDataManager._pluginData.reviewHeatmap (預設 65 張 = 1.0 TU) ---
TimeBankTrackerPlugin.prototype.getTodayDateStr = function() {
    const shifted = new Date(Date.now() - 2 * 3600 * 1000); // 凌晨 2:00 換日線，與 SR 保持一致
    const y = shifted.getFullYear();
    const m = String(shifted.getMonth() + 1).padStart(2, "0");
    const d = String(shifted.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
};

const _origEnsureSettingsV160 = TimeBankTrackerPlugin.prototype.ensureSettings;
TimeBankTrackerPlugin.prototype.ensureSettings = function() {
    _origEnsureSettingsV160.call(this);
    if (typeof this.data.settings.srCardsPerTU !== "number" || this.data.settings.srCardsPerTU <= 0) {
        this.data.settings.srCardsPerTU = 65; // 依長期日均 67 張設定：65 張 = 1.0 TU
    }
};

TimeBankTrackerPlugin.prototype.getSrStatsForDate = async function(dateStr) {
    const altDateStr = dateStr.replace(/-0(\d)/g, "-$1");
    const readCards = (map) => {
        if (!map || typeof map !== "object") return null;
        if (typeof map[dateStr] === "number") return map[dateStr];
        if (typeof map[altDateStr] === "number") return map[altDateStr];
        return null;
    };
    const readMins = (history) => {
        if (!history || typeof history !== "object") return null;
        const entry = history[dateStr] || history[altDateStr];
        if (!entry || typeof entry !== "object") return null;
        const decks = entry.deckSeconds || {};
        const totalSec = Object.values(decks).reduce((sum, v) => sum + (Number(v) || 0), 0);
        return Math.round(totalSec / 60);
    };
    try {
        const srPlugin = this.app?.plugins?.plugins?.["obsidian-spaced-repetition"];
        const memData = srPlugin?._dataManager?.pluginDataManager?._pluginData
            || srPlugin?.data
            || srPlugin?.dataManager?.pluginData;
        let cards = readCards(memData?.reviewHeatmap);
        let mins = readMins(memData?.studyTimeHistory);

        if (cards === null || mins === null) {
            const rawPath = this.app.vault.configDir + "/plugins/obsidian-spaced-repetition/data.json";
            if (await this.app.vault.adapter.exists(rawPath)) {
                const parsed = JSON.parse(await this.app.vault.adapter.read(rawPath));
                if (cards === null) cards = readCards(parsed?.reviewHeatmap);
                if (mins === null) mins = readMins(parsed?.studyTimeHistory);
            }
        }
        return { cards: cards || 0, mins: mins || 0 };
    } catch (e) {
        return { cards: 0, mins: 0 };
    }
};

const _origRawParseV160 = TimeBankTrackerPlugin.prototype._rawParseFile;
TimeBankTrackerPlugin.prototype._rawParseFile = async function(file, showNotice) {
    await _origRawParseV160.call(this, file, false);
    this.ensureSettings();
    const dateStr = file.basename;
    const rec = this.data.dailyRecords[dateStr];
    if (rec) {
        const srStats = await this.getSrStatsForDate(dateStr);
        const srCards = srStats.cards;
        const srMins = srStats.mins;
        const cardsPerTU = Number(this.data.settings.srCardsPerTU || 65);
        const cardTU = srCards / cardsPerTU;
        const timeTU = srMins / 45;
        const srTU = Number(Math.max(cardTU, timeTU).toFixed(2));
        delete rec.srWeightedMins;
        rec.srCards = srCards;
        rec.srMins = srMins;
        rec.srTU = srTU;
        rec.todayTU = Number(((rec.todayTU || 0) + srTU).toFixed(2));
        if (typeof rec.targetTU === "number" && !rec.graceUsed) {
            rec.netDelta = Number((rec.todayTU - rec.targetTU + (rec.bonusTU || 0)).toFixed(2));
        }
    }
};

const _origRenderInlineV160 = TimeBankTrackerPlugin.prototype.renderInlineDashboard;
TimeBankTrackerPlugin.prototype.renderInlineDashboard = function(el, dateStr) {
    _origRenderInlineV160.call(this, el, dateStr);
    const rec = this.data.dailyRecords[dateStr];
    const dimRow = el.querySelector(".tb-dim-row");
    if (rec && dimRow && (rec.srCards || 0) > 0) {
        dimRow.setText(dimRow.getText() + " ｜ 🧠 SR複習 " + rec.srCards + "張 (+" + rec.srTU + " TU)");
    }
};

const _origSettingDisplayV160 = TimeBankSettingTab.prototype.display;
TimeBankSettingTab.prototype.display = function() {
    _origSettingDisplayV160.call(this);
    const { containerEl } = this;
    containerEl.createEl("h3", { text: "🧠 Spaced Repetition 刷卡自動入帳設定" });
    new Setting(containerEl)
        .setName("SR 刷卡 1.0 TU 所需卡片張數")
        .setDesc("自動讀取 SR 熱力圖每日複習張數（無上限）。依日均 67 張建議預設 65 張 = 1.0 TU。")
        .addText(t => t.setValue(String(this.plugin.data.settings.srCardsPerTU || 65)).onChange(async (v) => {
            const num = parseFloat(v);
            if (!isNaN(num) && num > 0) {
                this.plugin.data.settings.srCardsPerTU = num;
                await this.plugin.saveData(this.plugin.data);
            }
        }));
};

module.exports = TimeBankTrackerPlugin;