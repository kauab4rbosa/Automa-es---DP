// Motor do indesign_mcp. ExtendScript = ECMAScript 3: sem JSON, map, indexOf de Array, trim, let/const.
// Convencoes: posicoes em mm relativas a pagina (x, y, w, h); corpo, entrelinha e fios em pontos.

// ---------- utilitarios ----------
function toJson(v) {
    var i, parts;
    if (v === null || v === undefined) { return "null"; }
    if (typeof v === "number") { return isFinite(v) ? String(v) : "null"; }
    if (typeof v === "boolean") { return String(v); }
    if (typeof v === "string") { return quote(v); }
    if (v instanceof Array) {
        parts = [];
        for (i = 0; i < v.length; i++) { parts.push(toJson(v[i])); }
        return "[" + parts.join(",") + "]";
    }
    if (typeof v === "object" && v.constructor === Object) {
        parts = [];
        for (i in v) {
            if (v.hasOwnProperty(i) && v[i] !== undefined) { parts.push(quote(i) + ":" + toJson(v[i])); }
        }
        return "{" + parts.join(",") + "}";
    }
    return quote(String(v));
}
function quote(s) {
    var out = '"', i, c, code;
    for (i = 0; i < s.length; i++) {
        c = s.charAt(i);
        code = s.charCodeAt(i);
        if (c === '"' || c === "\\") { out += "\\" + c; }
        else if (code < 32 || code > 126) { out += "\\u" + ("0000" + code.toString(16)).slice(-4); }
        else { out += c; }
    }
    return out + '"';
}
function has(o, k) { return o !== null && o !== undefined && o[k] !== undefined && o[k] !== null; }
function round(n) { return Math.round(Number(n) * 100) / 100; }
function fail(msg) { throw new Error(msg); }
function join(list) { return list.length ? list.join(", ") : "(nenhum)"; }
function pick(map, key, what) {
    var k, keys = [];
    if (map.hasOwnProperty(key)) { return map[key]; }
    for (k in map) { if (map.hasOwnProperty(k)) { keys.push(k); } }
    fail(what + " invalido: '" + key + "'. Use: " + keys.join(", "));
}
function inPoints(fn) {
    // Corpo, entrelinha e fio: em POINTS o numero nao tem ambiguidade de unidade.
    var old = app.scriptPreferences.measurementUnit;
    app.scriptPreferences.measurementUnit = MeasurementUnits.POINTS;
    try { return fn(); } finally { app.scriptPreferences.measurementUnit = old; }
}
function docOf() {
    if (app.documents.length === 0) { fail("Nenhum documento aberto. Use indesign_new_document ou indesign_open."); }
    return app.activeDocument;
}
/** @param {Document} d */
function docPath(d) { return d.saved ? File(d.fullName).fsName : null; }

// ---------- localizar objetos ----------
/** @param {Document} d */
function pageAt(d, ref) {
    var m, i, p;
    if (typeof ref === "number") {
        if (ref < 1 || ref > d.pages.length) { fail("Pagina " + ref + " nao existe (o documento tem " + d.pages.length + ")."); }
        return d.pages[ref - 1];
    }
    m = String(ref).split(":");
    for (i = 0; i < d.masterSpreads.length; i++) {
        if (d.masterSpreads[i].name === m[0] || d.masterSpreads[i].namePrefix === m[0]) {
            p = m.length > 1 ? Number(m[1]) : 1;
            if (!(p >= 1 && p <= d.masterSpreads[i].pages.length)) { fail("Pagina-mestre '" + ref + "' nao existe."); }
            return d.masterSpreads[i].pages[p - 1];
        }
    }
    fail("Pagina ou mestre '" + ref + "' nao encontrado. Use numero (1 = primeira) ou nome de mestre, ex. 'A' ou 'A:2'.");
}
/** @param {Document} d */
function masterAt(d, name) {
    if (name === "none") { return NothingEnum.NOTHING; }
    return pageAt(d, String(name)).parent;
}
/** @param {Document} d */
function pageList(d, refs) {
    var out = [], i;
    if (!refs) { for (i = 0; i < d.pages.length; i++) { out.push(d.pages[i]); } return out; }
    for (i = 0; i < refs.length; i++) { out.push(pageAt(d, refs[i])); }
    return out;
}
/** @param {Page} p */
function pageRef(p) {
    if (!p || !p.isValid) { return null; }
    if (p.parent instanceof MasterSpread) { return p.parent.name + ":" + (p.index + 1); }
    return p.documentOffset + 1;
}
/** @param {Document} d */
function itemAt(d, id) {
    var it = d.pageItems.itemByID(id), all, i;
    if (it.isValid) { return it.getElements()[0]; }
    all = d.allPageItems;
    for (i = 0; i < all.length; i++) { if (all[i].id === id) { return all[i]; } }
    fail("Objeto id " + id + " nao existe. Rode indesign_inspect para obter os ids atuais.");
}
/** @param {Document} d */
function frameAt(d, id) {
    var it = itemAt(d, id);
    if (!(it instanceof TextFrame)) { fail("Objeto id " + id + " nao e quadro de texto."); }
    return it;
}
function styleAt(list, name, what) {
    var i, names = [];
    for (i = 0; i < list.length; i++) {
        if (list[i].name === name) { return list[i]; }
        names.push(list[i].name);
    }
    fail(what + " '" + name + "' nao existe. Existentes: " + join(names));
}
/** @param {Document} d */
function paraStyle(d, n) { return styleAt(d.allParagraphStyles, n, "Estilo de paragrafo"); }
/** @param {Document} d */
function charStyle(d, n) { return n ? styleAt(d.allCharacterStyles, n, "Estilo de caractere") : d.characterStyles[0]; }
/** @param {Document} d */
function objStyle(d, n) { return styleAt(d.allObjectStyles, n, "Estilo de objeto"); }
/** @param {Document} d */
function swatchAt(d, name) {
    var s = d.swatches.itemByName(name === "none" ? "None" : name);
    if (!s.isValid) { fail("Amostra '" + name + "' nao existe. Crie com indesign_define_styles. Existentes: " + join(names(d.swatches))); }
    return s;
}
function names(coll) {
    var out = [], i;
    for (i = 0; i < coll.length; i++) { out.push(coll[i].name); }
    return out;
}
/** @param {Document} d */
function layerAt(d, name) {
    var l = d.layers.itemByName(name);
    return l.isValid ? l : d.layers.add({ name: name });
}
function findFont(spec) {
    // "Familia" ou "Familia/Estilo"
    var p = spec.split("/"), fam = p[0], sty = p.length > 1 ? p[1] : null, i, f, styles = [];
    if (sty) {
        f = app.fonts.itemByName(fam + "\t" + sty);
        if (f.isValid) { return f; }
    }
    for (i = 0; i < app.fonts.length; i++) {
        if (app.fonts[i].fontFamily === fam) {
            styles.push(app.fonts[i].fontStyleName);
            if (!sty && /^(regular|roman|book|normal)$/i.test(app.fonts[i].fontStyleName)) { return app.fonts[i]; }
        }
    }
    if (!sty && styles.length) { return app.fonts.itemByName(fam + "\t" + styles[0]); }
    fail(styles.length ? "Fonte '" + fam + "' nao tem o estilo '" + sty + "'. Tem: " + styles.join(", ")
        : "Fonte '" + fam + "' nao instalada. Consulte indesign_fonts.");
}
function languageAt(code) {
    var i, l, want = code.replace("-", "_").toLowerCase();
    for (i = 0; i < app.languagesWithVendors.length; i++) {
        l = app.languagesWithVendors[i];
        if (String(l.icuLocaleName).toLowerCase() === want) { return l; }
        if (want === "pt_br" && /portugu.*bra[sz]il/i.test(l.name)) { return l; }
    }
    fail("Idioma '" + code + "' nao disponivel neste InDesign.");
}

// ---------- geometria ----------
/** @param {Page} p */
function pageSize(p) { var b = p.bounds; return { w: round(b[3] - b[1]), h: round(b[2] - b[0]) }; }
/** @param {Page} p */
function marginBox(p) {
    // Em paginas espelhadas, "left" da margem e a interna; na pagina esquerda ela fica a direita.
    var m = p.marginPreferences, s = pageSize(p), flip = p.side === PageSideOptions.LEFT_HAND;
    var l = Number(flip ? m.right : m.left), r = Number(flip ? m.left : m.right);
    return { x: round(l), y: round(m.top), w: round(s.w - l - r), h: round(s.h - Number(m.top) - Number(m.bottom)) };
}
function toBounds(b) { return [b.y, b.x, b.y + b.h, b.x + b.w]; }
function fromBounds(g) { return { x: round(g[1]), y: round(g[0]), w: round(g[3] - g[1]), h: round(g[2] - g[0]) }; }
/** @param {Page} p */
function boxFor(p, spec) { return has(spec, "box") ? spec.box : marginBox(p); }

// ---------- texto ----------
var SPECIAL = {
    "{{pagina}}": "AUTO_PAGE_NUMBER", "{{quebra_quadro}}": "FRAME_BREAK",
    "{{quebra_pagina}}": "PAGE_BREAK", "{{quebra_coluna}}": "COLUMN_BREAK"
};
// blocks: [{style, runs: [[texto, estilo_de_caractere|null], ...]}]
/** @param {Document} d @param {Story} story */
function writeBlocks(d, story, blocks) {
    var i, j, a, run, any;
    for (i = 0; i < blocks.length; i++) {
        if (story.characters.length > 0) { story.insertionPoints[-1].contents = "\r"; }
        any = false;
        var marks = [];
        for (j = 0; j < blocks[i].runs.length; j++) {
            run = blocks[i].runs[j];
            if (run[0] === "") { continue; }
            a = story.characters.length;
            story.insertionPoints[-1].contents = SPECIAL.hasOwnProperty(run[0]) ? SpecialCharacters[SPECIAL[run[0]]] : run[0];
            marks.push([a, story.characters.length - 1, run[1]]);
            any = true;
        }
        if (!any) { continue; }
        if (blocks[i].style) { story.paragraphs[-1].applyParagraphStyle(paraStyle(d, blocks[i].style), true); }
        for (j = 0; j < marks.length; j++) {
            story.characters.itemByRange(marks[j][0], marks[j][1]).applyCharacterStyle(charStyle(d, marks[j][2]));
        }
    }
}
/** @param {TextFrame} f */
function frameStatus(f) {
    return { id: f.id, page: pageRef(f.parentPage), box: fromBounds(f.geometricBounds), overset: f.overflows, chars: f.characters.length };
}

// ---------- propriedades de objeto ----------
var FIT = { fill: "FILL_PROPORTIONALLY", fit: "PROPORTIONALLY", center: "CENTER_CONTENT", smart: "CONTENT_AWARE_FIT", frame_to_content: "FRAME_TO_CONTENT" };
var VALIGN = { top: "TOP_ALIGN", center: "CENTER_ALIGN", bottom: "BOTTOM_ALIGN", justify: "JUSTIFY_ALIGN" };
var WRAP = { none: "NONE", box: "BOUNDING_BOX_TEXT_WRAP", contour: "CONTOUR", jump: "JUMP_OBJECT_TEXT_WRAP" };
var AUTOSIZE = { off: "OFF", height: "HEIGHT_ONLY", both: "HEIGHT_AND_WIDTH" };
var ORDER = { front: "bringToFront", back: "sendToBack", forward: "bringForward", backward: "sendBackward" };

/** @param {Rectangle} it */
function placeImage(it, path, fit) {
    if (it instanceof TextFrame) { fail("Quadro de texto nao recebe imagem; crie um item 'image'."); }
    it.place(File(path));
    it.fit(FitOptions[pick(FIT, fit || "fill", "fit")]);
    if ((fit || "fill") === "fit") { it.fit(FitOptions.CENTER_CONTENT); }
}
/** @param {Document} d @param {TextFrame} it */
function applyProps(d, it, s) {
    var tf, corner, i;
    if (has(s, "object_style")) { it.applyObjectStyle(objStyle(d, s.object_style), true); }
    if (has(s, "layer")) { it.itemLayer = layerAt(d, s.layer); }
    if (has(s, "name")) { it.name = s.name; }
    if (has(s, "label")) { it.label = s.label; }
    if (has(s, "fill")) { it.fillColor = swatchAt(d, s.fill); }
    if (has(s, "fill_tint")) { it.fillTint = s.fill_tint; }
    if (has(s, "stroke")) { it.strokeColor = swatchAt(d, s.stroke); }
    if (has(s, "stroke_pt")) { inPoints(function () { it.strokeWeight = s.stroke_pt; }); }
    if (has(s, "opacity")) { it.transparencySettings.blendingSettings.opacity = s.opacity; }
    if (has(s, "corner_mm")) {
        corner = ["topLeft", "topRight", "bottomLeft", "bottomRight"];
        for (i = 0; i < 4; i++) {
            it[corner[i] + "CornerOption"] = s.corner_mm > 0 ? CornerOptions.ROUNDED_CORNER : CornerOptions.NONE;
            it[corner[i] + "CornerRadius"] = s.corner_mm;
        }
    }
    if (has(s, "wrap")) {
        it.textWrapPreferences.textWrapMode = TextWrapModes[pick(WRAP, s.wrap, "wrap")];
        if (has(s, "wrap_offset_mm") && s.wrap !== "none") {
            it.textWrapPreferences.textWrapOffset = s.wrap === "contour" ? s.wrap_offset_mm
                : [s.wrap_offset_mm, s.wrap_offset_mm, s.wrap_offset_mm, s.wrap_offset_mm];
        }
    }
    if (has(s, "alt_text")) {
        it.objectExportOptions.altTextSourceType = SourceType.SOURCE_CUSTOM;
        it.objectExportOptions.customAltText = s.alt_text;
    }
    if (it instanceof TextFrame) {
        tf = it.textFramePreferences;
        if (has(s, "columns")) { tf.textColumnCount = s.columns; }
        if (has(s, "gutter_mm")) { tf.textColumnGutter = s.gutter_mm; }
        if (has(s, "inset_mm")) { tf.insetSpacing = [s.inset_mm, s.inset_mm, s.inset_mm, s.inset_mm]; }
        if (has(s, "valign")) { tf.verticalJustification = VerticalJustification[pick(VALIGN, s.valign, "valign")]; }
        if (has(s, "autosize")) {
            if (s.autosize !== "off") { tf.autoSizingReferencePoint = AutoSizingReferenceEnum.TOP_LEFT_POINT; }
            tf.autoSizingType = AutoSizingTypeEnum[pick(AUTOSIZE, s.autosize, "autosize")];
        }
    }
    if (has(s, "image")) { placeImage(it, s.image, s.fit); }
    else if (has(s, "fit")) { it.fit(FitOptions[pick(FIT, s.fit, "fit")]); }
    if (has(s, "rotation")) { it.absoluteRotationAngle = s.rotation; }
    if (has(s, "order")) { it[pick(ORDER, s.order, "order")](); }
    if (has(s, "locked")) { it.locked = s.locked; }
}

// ---------- estilos ----------
var ALIGN = { left: "LEFT_ALIGN", center: "CENTER_ALIGN", right: "RIGHT_ALIGN", justify: "LEFT_JUSTIFIED", justify_all: "FULLY_JUSTIFIED" };
var CASE = { normal: "NORMAL", caps: "ALL_CAPS", small_caps: "SMALL_CAPS" };
var START = { anywhere: "ANYWHERE", column: "NEXT_COLUMN", frame: "NEXT_FRAME", page: "NEXT_PAGE", odd_page: "NEXT_ODD_PAGE" };

/** @param {Document} d @param {ParagraphStyle} st */
function applyTextProps(d, st, s) {
    var f;
    if (has(s, "font")) { f = findFont(s.font); st.appliedFont = f; st.fontStyle = f.fontStyleName; }
    inPoints(function () {
        if (has(s, "size_pt")) { st.pointSize = s.size_pt; }
        if (has(s, "leading_pt")) { st.leading = s.leading_pt; }
        if (has(s, "baseline_shift_pt")) { st.baselineShift = s.baseline_shift_pt; }
    });
    if (has(s, "tracking")) { st.tracking = s.tracking; }
    if (has(s, "color")) { st.fillColor = swatchAt(d, s.color); }
    if (has(s, "case")) { st.capitalization = Capitalization[pick(CASE, s["case"], "case")]; }
    if (has(s, "underline")) { st.underline = s.underline; }
}
function upsert(coll, all, name) {
    var i;
    for (i = 0; i < all.length; i++) { if (all[i].name === name) { return all[i]; } }
    return coll.add({ name: name });
}
/** @param {Document} d */
function defSwatch(d, s) {
    var c = d.colors.itemByName(s.name), rgb = has(s, "rgb");
    if (!c.isValid) { c = d.colors.add({ name: s.name }); }
    c.model = s.spot ? ColorModel.SPOT : ColorModel.PROCESS;
    c.space = rgb ? ColorSpace.RGB : ColorSpace.CMYK;
    c.colorValue = rgb ? s.rgb : s.cmyk;
}
/** @param {Document} d */
function defParagraph(d, s) {
    /** @type {ParagraphStyle} */
    var st = upsert(d.paragraphStyles, d.allParagraphStyles, s.name), i, g;
    if (has(s, "based_on")) { st.basedOn = paraStyle(d, s.based_on); }
    applyTextProps(d, st, s);
    if (has(s, "language")) { st.appliedLanguage = languageAt(s.language); }
    if (has(s, "align")) { st.justification = Justification[pick(ALIGN, s.align, "align")]; }
    if (has(s, "hyphenate")) { st.hyphenation = s.hyphenate; }
    if (has(s, "space_before_mm")) { st.spaceBefore = s.space_before_mm; }
    if (has(s, "space_after_mm")) { st.spaceAfter = s.space_after_mm; }
    if (has(s, "left_indent_mm")) { st.leftIndent = s.left_indent_mm; }
    if (has(s, "first_line_indent_mm")) { st.firstLineIndent = s.first_line_indent_mm; }
    if (has(s, "baseline_grid")) { st.gridAlignment = s.baseline_grid ? GridAlignment.ALIGN_BASELINE : GridAlignment.NONE; }
    if (has(s, "keep_with_next")) { st.keepWithNext = s.keep_with_next; }
    if (has(s, "keep_lines")) {
        st.keepLinesTogether = s.keep_lines > 0;
        if (s.keep_lines > 0) { st.keepFirstLines = s.keep_lines; st.keepLastLines = s.keep_lines; }
    }
    if (has(s, "start")) { st.startParagraph = StartParagraph[pick(START, s.start, "start")]; }
    if (has(s, "drop_cap_lines")) { st.dropCapLines = s.drop_cap_lines; st.dropCapCharacters = s.drop_cap_lines > 1 ? 1 : 0; }
    if (has(s, "bullet")) {
        st.bulletsAndNumberingListType = s.bullet === "none" ? ListType.NO_LIST
            : (s.bullet === "number" ? ListType.NUMBERED_LIST : ListType.BULLET_LIST);
    }
    if (has(s, "rule_below_pt")) {
        st.ruleBelow = s.rule_below_pt > 0;
        if (s.rule_below_pt > 0) {
            inPoints(function () { st.ruleBelowLineWeight = s.rule_below_pt; });
            if (has(s, "rule_below_color")) { st.ruleBelowColor = swatchAt(d, s.rule_below_color); }
            if (has(s, "rule_below_offset_mm")) { st.ruleBelowOffset = s.rule_below_offset_mm; }
        }
    }
    if (has(s, "grep_styles")) {
        while (st.nestedGrepStyles.length) { st.nestedGrepStyles[0].remove(); }
        for (i = 0; i < s.grep_styles.length; i++) {
            g = s.grep_styles[i];
            st.nestedGrepStyles.add({ grepExpression: g.grep, appliedCharacterStyle: charStyle(d, g.char_style) });
        }
    }
    if (has(s, "next_style")) { st.nextStyle = paraStyle(d, s.next_style); }
}
/** @param {Document} d */
function defCharacter(d, s) { applyTextProps(d, upsert(d.characterStyles, d.allCharacterStyles, s.name), s); }
/** @param {Document} d */
function defObject(d, s) {
    /** @type {ObjectStyle} */
    var st = upsert(d.objectStyles, d.allObjectStyles, s.name);
    if (has(s, "fill")) { st.enableFill = true; st.fillColor = swatchAt(d, s.fill); }
    if (has(s, "fill_tint")) { st.enableFill = true; st.fillTint = s.fill_tint; }
    if (has(s, "stroke")) { st.enableStroke = true; st.strokeColor = swatchAt(d, s.stroke); }
    if (has(s, "stroke_pt")) { st.enableStroke = true; inPoints(function () { st.strokeWeight = s.stroke_pt; }); }
    if (has(s, "inset_mm")) {
        st.enableTextFrameGeneralOptions = true;
        st.textFramePreferences.insetSpacing = [s.inset_mm, s.inset_mm, s.inset_mm, s.inset_mm];
    }
    if (has(s, "paragraph_style")) { st.enableParagraphStyle = true; st.appliedParagraphStyle = paraStyle(d, s.paragraph_style); }
}
// Executa cada elemento de um lote e devolve o erro de cada um, sem perder os que deram certo.
function batch(list, fn) {
    var out = { done: [], errors: [] }, i;
    for (i = 0; i < list.length; i++) {
        try { out.done.push(fn(list[i], i)); }
        catch (e) { out.errors.push({ index: i, name: list[i].name || list[i].id || null, error: e.message }); }
    }
    return out;
}

/** @param {Page} p */
function setMargins(p, m, columns, gutter) {
    var mp = p.marginPreferences;
    if (m) { mp.top = m.top; mp.bottom = m.bottom; mp.left = m.inner; mp.right = m.outer; }
    if (columns) { mp.columnCount = columns; }
    if (gutter !== undefined && gutter !== null) { mp.columnGutter = gutter; }
}
/** @param {Document} d */
function setBaseline(d, start, step) {
    inPoints(function () { d.gridPreferences.baselineDivision = step; });
    d.gridPreferences.baselineGridRelativeOption = BaselineGridRelativeOption.TOP_OF_PAGE_OF_BASELINE_GRID_RELATIVE_OPTION;
    d.gridPreferences.baselineStart = start;
}

// ---------- auditoria ----------
/** @param {Document} d */
function auditDoc(d, o) {
    var issues = [], limit = 200, total = 0, i, j, k, it, b, st, pg, ps, bl, ranges, lines, last, img, ppi, frames, a, c;
    function add(sev, type, page, id, msg) {
        total++;
        if (issues.length < limit) { issues.push({ severity: sev, type: type, page: page, id: id, message: msg }); }
    }
    function clip(s) { return String(s).replace(/[\r\n\t]+/g, " ").slice(0, 50); }
    function storyPage(s) { var t = s.textContainers; return t.length ? pageRef(t[t.length - 1].parentPage) : null; }
    bl = Number(d.documentPreferences.documentBleedTopOffset);

    for (i = 0; i < d.stories.length; i++) {
        st = d.stories[i];
        pg = storyPage(st);
        k = st.textContainers.length ? st.textContainers[st.textContainers.length - 1].id : null;
        if (st.overflows) { add("erro", "texto_excedente", pg, k, "Texto nao cabe no quadro: '" + clip(st.contents) + "'"); }
        for (j = 0; j < st.tables.length; j++) {
            for (a = 0; a < st.tables[j].cells.length; a++) {
                if (st.tables[j].cells[a].overflows) { add("erro", "celula_excedente", pg, k, "Celula " + st.tables[j].cells[a].name + " com texto excedente"); }
            }
        }
        ranges = st.textStyleRanges;
        inPoints(function () {
            var r, q;
            for (q = 0; q < ranges.length; q++) {
                r = ranges[q];
                if (Number(r.pointSize) < o.min_text_pt && /\S/.test(String(r.contents))) {
                    add("aviso", "corpo_pequeno", pg, k, "Texto em " + round(r.pointSize) + " pt: '" + clip(r.contents) + "'");
                }
            }
        });
        for (j = 0; j < st.paragraphs.length; j++) {
            a = st.paragraphs[j];
            if (!/\S/.test(String(a.contents))) { add("aviso", "paragrafo_vazio", pg, k, "Paragrafo vazio usado como espaco; use espaco antes/depois no estilo"); continue; }
            if (a.appliedParagraphStyle.id === d.paragraphStyles[0].id || a.appliedParagraphStyle.id === d.paragraphStyles[1].id) {
                add("aviso", "sem_estilo", pg, k, "Paragrafo sem estilo proprio: '" + clip(a.contents) + "'");
            } else if (a.styleOverridden) { add("info", "ajuste_local", pg, k, "Formatacao local sobre o estilo '" + a.appliedParagraphStyle.name + "': '" + clip(a.contents) + "'"); }
            lines = a.lines;
            if (lines.length > 2) {
                last = String(lines[-1].contents).replace(/\s+$/, "");
                if (last.length > 0 && last.length <= 5) { add("aviso", "forca", pg, k, "Ultima linha curta demais: '" + last + "' em '" + clip(a.contents) + "'"); }
            }
        }
    }
    for (i = 0; i < d.links.length; i++) {
        if (d.links[i].status === LinkStatus.LINK_MISSING || d.links[i].status === LinkStatus.LINK_INACCESSIBLE) { add("erro", "link_ausente", null, null, "Arquivo nao encontrado: " + d.links[i].name); }
        else if (d.links[i].status === LinkStatus.LINK_OUT_OF_DATE) { add("aviso", "link_desatualizado", null, null, "Arquivo modificado: " + d.links[i].name); }
    }
    for (i = 0; i < d.fonts.length; i++) {
        if (d.fonts[i].status !== FontStatus.INSTALLED) { add("erro", "fonte_ausente", null, null, "Fonte nao disponivel: " + String(d.fonts[i].name).replace("\t", " ")); }
    }
    for (i = 0; i < d.allGraphics.length; i++) {
        img = d.allGraphics[i];
        it = img.parent;
        pg = pageRef(it.parentPage);
        if (img instanceof Image) {
            try {
                ppi = Math.min(img.effectivePpi[0], img.effectivePpi[1]);
                if (ppi < o.min_ppi) { add(ppi < o.min_ppi / 2 ? "erro" : "aviso", "baixa_resolucao", pg, it.id, "Imagem com " + Math.round(ppi) + " ppi efetivos (minimo " + o.min_ppi + ")"); }
                if (o.print && /RGB/i.test(String(img.space))) { add("info", "imagem_rgb", pg, it.id, "Imagem em RGB; confira a conversao na exportacao"); }
            } catch (e1) { add("info", "imagem_ilegivel", pg, it.id, "Nao foi possivel ler resolucao: " + e1.message); }
        }
        if (it.objectExportOptions.altTextSourceType === SourceType.SOURCE_CUSTOM ? !it.objectExportOptions.customAltText : true) {
            add("info", "sem_texto_alternativo", pg, it.id, "Imagem sem texto alternativo proprio");
        }
    }
    if (o.print) {
        for (i = 0; i < d.colors.length; i++) {
            if (d.colors[i].name && d.colors[i].space === ColorSpace.RGB) { add("aviso", "amostra_rgb", null, null, "Amostra em RGB para impressao: " + d.colors[i].name); }
        }
    }
    for (i = 0; i < d.pages.length; i++) {
        ps = pageSize(d.pages[i]);
        frames = [];
        for (j = 0; j < d.pages[i].allPageItems.length; j++) {
            it = d.pages[i].allPageItems[j];
            if (it.parent instanceof Group || !(it.parent instanceof Spread)) { continue; }
            b = fromBounds(it.geometricBounds);
            if (it instanceof TextFrame) {
                if (it.contents === "" && it.tables.length === 0 && it.previousTextFrame === null) { add("aviso", "quadro_vazio", i + 1, it.id, "Quadro de texto vazio"); }
                if (b.x < -0.1 || b.y < -0.1 || b.x + b.w > ps.w + 0.1 || b.y + b.h > ps.h + 0.1) { add("aviso", "texto_fora_da_pagina", i + 1, it.id, "Quadro de texto ultrapassa a pagina"); }
                else if (o.print && (b.x < 3 || b.y < 3 || b.x + b.w > ps.w - 3 || b.y + b.h > ps.h - 3)) { add("aviso", "area_de_seguranca", i + 1, it.id, "Texto a menos de 3 mm do corte"); }
                frames.push({ id: it.id, b: b });
            } else if (o.print && bl > 0) {
                // Encosta no corte (ou quase) sem cobrir a sangria: risco de filete branco.
                a = [b.x, b.y, ps.w - b.x - b.w, ps.h - b.y - b.h];
                if (d.documentPreferences.facingPages) { a[d.pages[i].side === PageSideOptions.LEFT_HAND ? 2 : 0] = -999; }
                for (k = 0; k < 4; k++) {
                    if (a[k] < 0.5 && a[k] > -bl + 0.05 && a[k] !== -999) { add("erro", "sem_sangria", i + 1, it.id, "Elemento encosta no corte sem cobrir a sangria de " + bl + " mm"); break; }
                }
            }
        }
        for (j = 0; j < frames.length; j++) {
            for (k = j + 1; k < frames.length; k++) {
                a = frames[j].b; c = frames[k].b;
                if (Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x) > 0.5 && Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y) > 0.5) {
                    add("aviso", "textos_sobrepostos", i + 1, frames[k].id, "Quadros de texto " + frames[j].id + " e " + frames[k].id + " se sobrepoem");
                }
            }
        }
    }
    return { total: total, truncated: total > issues.length, issues: issues };
}

// ---------- busca e troca ----------
function resetGrep() { app.findGrepPreferences = NothingEnum.NOTHING; app.changeGrepPreferences = NothingEnum.NOTHING; }
/** @param {Document} d @param {Document} target */
function grepRun(d, target, find, change, dry, fmt) {
    var found, i, samples = [], n;
    resetGrep();
    try {
        app.findChangeGrepOptions.includeLockedLayersForFind = false;
        app.findChangeGrepOptions.includeLockedStoriesForFind = false;
        app.findChangeGrepOptions.includeHiddenLayers = false;
        app.findChangeGrepOptions.includeMasterPages = true;
        app.findChangeGrepOptions.includeFootnotes = true;
        app.findGrepPreferences.findWhat = find;
        if (fmt && fmt.find_style) { app.findGrepPreferences.appliedParagraphStyle = paraStyle(d, fmt.find_style); }
        found = target.findGrep(false);
        n = found.length;
        for (i = 0; i < Math.min(n, 5); i++) { samples.push(String(found[i].contents).slice(0, 80)); }
        if (!dry && n > 0) {
            if (change !== null && change !== undefined) { app.changeGrepPreferences.changeTo = change; }
            if (fmt && fmt.change_style) { app.changeGrepPreferences.appliedParagraphStyle = paraStyle(d, fmt.change_style); }
            if (fmt && fmt.change_char_style) { app.changeGrepPreferences.appliedCharacterStyle = charStyle(d, fmt.change_char_style); }
            target.changeGrep(false);
        }
        return { count: n, samples: samples };
    } finally { resetGrep(); }
}
/** @param {Document} d */
function storyTarget(d, id) { return has({ v: id }, "v") ? frameAt(d, id).parentStory : d; }

// ---------- API ----------
var READ_STEP = "MCP: leitura";
var API = {
    status: function () {
        var i, docs = [];
        for (i = 0; i < app.documents.length; i++) {
            docs.push({ name: app.documents[i].name, path: docPath(app.documents[i]), modified: app.documents[i].modified, active: app.documents[i].id === app.activeDocument.id });
        }
        return { version: app.version, documents: docs, pdf_presets: names(app.pdfExportPresets), preflight_profiles: names(app.preflightProfiles) };
    },
    fonts: function (a) {
        var i, f, fam = {}, k, out = [], q = (a.query || "").toLowerCase();
        for (i = 0; i < app.fonts.length; i++) {
            f = app.fonts[i];
            if (q && String(f.fontFamily).toLowerCase().indexOf(q) < 0) { continue; }
            if (f.status !== FontStatus.INSTALLED) { continue; }
            if (!fam.hasOwnProperty(f.fontFamily)) { fam[f.fontFamily] = []; }
            fam[f.fontFamily].push(f.fontStyleName);
        }
        for (k in fam) { if (fam.hasOwnProperty(k)) { out.push({ family: k, styles: fam[k] }); } }
        return { total: out.length, fonts: out.slice(0, a.limit) };
    },
    inspect: function (a) {
        var d = docOf(), i, p, dp = d.documentPreferences, out, pages = [], links = [], sw = [];
        for (i = 0; i < d.pages.length && i < 100; i++) {
            p = d.pages[i];
            pages.push({ page: i + 1, name: p.name, size: pageSize(p), margin_box: marginBox(p), columns: p.marginPreferences.columnCount,
                gutter: round(p.marginPreferences.columnGutter), master: p.appliedMaster && p.appliedMaster.isValid ? p.appliedMaster.name : null, items: p.pageItems.length });
        }
        for (i = 0; i < d.links.length && i < 100; i++) { links.push({ name: d.links[i].name, path: String(d.links[i].filePath), status: String(d.links[i].status) }); }
        out = {
            name: d.name, path: docPath(d), page_count: d.pages.length, facing: dp.facingPages, bleed_mm: round(dp.documentBleedTopOffset),
            baseline_start_mm: round(d.gridPreferences.baselineStart), baseline_step_pt: inPoints(function () { return round(d.gridPreferences.baselineDivision); }),
            pages: pages, masters: names(d.masterSpreads), layers: names(d.layers), swatches: names(d.swatches),
            paragraph_styles: names(d.allParagraphStyles), character_styles: names(d.allCharacterStyles), object_styles: names(d.allObjectStyles), links: links
        };
        return out;
    },
    items: function (a) {
        var d = docOf(), ps = pageList(d, a.pages), out = [], i, j, it, o, list, n = 0;
        for (i = 0; i < ps.length; i++) {
            list = ps[i].allPageItems;
            for (j = 0; j < list.length; j++) {
                it = list[j];
                if (it instanceof Image || it instanceof PDF || it instanceof EPS) { continue; }
                n++;
                if (n <= a.offset || out.length >= a.limit) { continue; }
                o = { id: it.id, page: pageRef(ps[i]), type: it.constructor.name, box: fromBounds(it.geometricBounds), name: it.name || undefined, layer: it.itemLayer.name };
                if (it.locked) { o.locked = true; }
                if (it instanceof TextFrame) {
                    o.text = String(it.contents).slice(0, a.text_chars);
                    o.style = it.paragraphs.length ? it.paragraphs[0].appliedParagraphStyle.name : null;
                    o.overset = it.overflows;
                    if (it.nextTextFrame) { o.next_frame = it.nextTextFrame.id; }
                } else if (has(it, "allGraphics") && it.allGraphics.length && !(it instanceof Group)) {
                    o.image = it.allGraphics[0].itemLink ? it.allGraphics[0].itemLink.name : "(incorporada)";
                }
                if (!(it instanceof Group) && it.fillColor && it.fillColor.isValid) { o.fill = it.fillColor.name; }
                out.push(o);
            }
        }
        return { total: n, offset: a.offset, items: out, has_more: n > a.offset + out.length };
    },
    read_text: function (a) {
        var s = frameAt(docOf(), a.frame_id).parentStory, out = [], i, p;
        for (i = a.offset; i < s.paragraphs.length && out.length < a.limit; i++) {
            p = s.paragraphs[i];
            out.push({ i: i, style: p.appliedParagraphStyle.name, text: String(p.contents).replace(/\r$/, "") });
        }
        return { total_paragraphs: s.paragraphs.length, overset: s.overflows, paragraphs: out, has_more: a.offset + out.length < s.paragraphs.length };
    },
    new_document: function (a) {
        var d = app.documents.add(), dp = d.documentPreferences, i, j;
        d.viewPreferences.rulerOrigin = RulerOrigin.PAGE_ORIGIN;
        d.viewPreferences.horizontalMeasurementUnits = MeasurementUnits.MILLIMETERS;
        d.viewPreferences.verticalMeasurementUnits = MeasurementUnits.MILLIMETERS;
        dp.intent = a.print ? DocumentIntentOptions.PRINT_INTENT : DocumentIntentOptions.WEB_INTENT;
        dp.facingPages = a.facing;
        dp.pageWidth = a.width;
        dp.pageHeight = a.height;
        dp.pagesPerDocument = a.pages;
        dp.documentBleedUniformSize = true;
        dp.documentBleedTopOffset = a.bleed;
        for (i = 0; i < d.masterSpreads.length; i++) {
            for (j = 0; j < d.masterSpreads[i].pages.length; j++) { setMargins(d.masterSpreads[i].pages[j], a.margins, a.columns, a.gutter); }
        }
        for (i = 0; i < d.pages.length; i++) { setMargins(d.pages[i], a.margins, a.columns, a.gutter); }
        setBaseline(d, a.margins.top, a.baseline_pt);
        return { name: d.name, pages: d.pages.length, masters: names(d.masterSpreads), margin_box: marginBox(d.pages[0]) };
    },
    open: function (a) { var d = app.open(File(a.path)); return { name: d.name, path: docPath(d), pages: d.pages.length }; },
    activate: function (a) {
        var d = app.documents.itemByName(a.name);
        if (!d.isValid) { fail("Documento '" + a.name + "' nao esta aberto. Abertos: " + join(names(app.documents))); }
        app.activeDocument = d;
        return { name: d.name };
    },
    save: function (a) {
        var d = docOf();
        if (a.path) { d = d.save(File(a.path)); }
        else if (d.saved) { d = d.save(); }
        else { fail("Documento nunca foi salvo; informe path."); }
        return { name: d.name, path: docPath(d) };
    },
    close: function (a) {
        var d = docOf(), n = d.name;
        if (d.modified && !a.discard_changes) { fail("'" + n + "' tem alteracoes nao salvas. Salve antes, ou passe discard_changes=true se o usuario confirmar."); }
        d.close(SaveOptions.NO);
        return { closed: n };
    },
    define_styles: function (a) {
        var d = docOf(), out = {};
        function run(key, list, fn) { out[key] = batch(list || [], function (s) { fn(d, s); return s.name; }); }
        run("swatches", a.swatches, defSwatch);
        run("character_styles", a.character_styles, defCharacter);
        run("paragraph_styles", a.paragraph_styles, defParagraph);
        run("object_styles", a.object_styles, defObject);
        return out;
    },
    set_layout: function (a) {
        var d = docOf(), ps = pageList(d, a.pages), i, j;
        for (i = 0; i < ps.length; i++) {
            setMargins(ps[i], a.margins, a.columns, a.gutter);
            for (j = 0; j < (a.vertical_guides || []).length; j++) { ps[i].guides.add(undefined, { orientation: HorizontalOrVertical.VERTICAL, location: a.vertical_guides[j] }); }
            for (j = 0; j < (a.horizontal_guides || []).length; j++) { ps[i].guides.add(undefined, { orientation: HorizontalOrVertical.HORIZONTAL, location: a.horizontal_guides[j] }); }
        }
        if (has(a, "baseline_pt")) { setBaseline(d, has(a, "baseline_start_mm") ? a.baseline_start_mm : marginBox(ps[0]).y, a.baseline_pt); }
        return { pages: ps.length, margin_box: marginBox(ps[0]) };
    },
    pages: function (a) {
        var d = docOf(), i, ps, m, src;
        if (a.action === "add") {
            for (i = 0; i < a.count; i++) {
                src = has(a, "after") ? d.pages.add(LocationOptions.AFTER, pageAt(d, a.after + i)) : d.pages.add(LocationOptions.AT_END);
                if (a.master) { src.appliedMaster = masterAt(d, a.master); }
            }
        } else if (a.action === "new_master") {
            m = d.masterSpreads.add(d.documentPreferences.facingPages ? 2 : 1, { namePrefix: a.prefix, baseName: a.name });
            return { master: m.name, pages: m.pages.length };
        } else {
            ps = pageList(d, a.pages);
            if (a.action === "delete" && ps.length >= d.pages.length) { fail("O documento precisa manter ao menos uma pagina."); }
            for (i = ps.length - 1; i >= 0; i--) { if (a.action === "delete") { ps[i].remove(); } }
            for (i = 0; i < ps.length; i++) {
                if (a.action === "duplicate") { ps[i].duplicate(LocationOptions.AT_END); }
                else if (a.action === "apply_master") { ps[i].appliedMaster = masterAt(d, a.master); }
                else if (a.action === "move") { ps[i].move(LocationOptions.AFTER, pageAt(d, a.after)); }
            }
        }
        return { page_count: d.pages.length, masters: names(d.masterSpreads) };
    },
    create_items: function (a) {
        var d = docOf();
        return batch(a.items, function (s) {
            var p = pageAt(d, s.page), it, b = toBounds(boxFor(p, s));
            if (s.type === "text") { it = p.textFrames.add(undefined, undefined, undefined, { geometricBounds: b }); }
            else if (s.type === "ellipse") { it = p.ovals.add(undefined, undefined, undefined, { geometricBounds: b }); it.strokeWeight = 0; }
            else if (s.type === "line") { it = p.graphicLines.add(undefined, undefined, undefined, { geometricBounds: b }); }
            else {
                it = p.rectangles.add(undefined, undefined, undefined, { geometricBounds: b });
                // Retangulo novo herda os padroes do aplicativo; partir do zero evita fio indesejado.
                it.strokeWeight = 0;
                if (s.type === "image") { it.contentType = ContentType.GRAPHIC_TYPE; }
            }
            try {
                applyProps(d, it, s);
                if (s.type === "text" && s.blocks) { writeBlocks(d, it.parentStory, s.blocks); }
            } catch (e) { it.remove(); throw e; }
            if (s.type === "text") { return frameStatus(it); }
            return { id: it.id, page: pageRef(p), type: s.type, name: s.name, box: fromBounds(it.geometricBounds) };
        });
    },
    edit_items: function (a) {
        var d = docOf();
        return batch(a.items, function (s) {
            var it = itemAt(d, s.id);
            if (s.locked === false) { it.locked = false; }
            if (s["delete"]) { it.remove(); return { id: s.id, deleted: true }; }
            if (has(s, "box")) { it.geometricBounds = toBounds(s.box); }
            applyProps(d, it, s);
            return it instanceof TextFrame ? frameStatus(it) : { id: it.id, box: fromBounds(it.geometricBounds) };
        });
    },
    arrange: function (a) {
        var d = docOf(), its = [], i, g, H = {
            left: "LEFT_EDGES", center: "HORIZONTAL_CENTERS", right: "RIGHT_EDGES", top: "TOP_EDGES", middle: "VERTICAL_CENTERS", bottom: "BOTTOM_EDGES"
        }, ref = { items: "ITEM_BOUNDS", margins: "MARGIN_BOUNDS", page: "PAGE_BOUNDS" };
        for (i = 0; i < a.ids.length; i++) { its.push(itemAt(d, a.ids[i])); }
        if (a.action === "group") { g = its[0].parentPage.groups.add(its); return { group_id: g.id }; }
        if (a.action === "ungroup") {
            for (i = 0; i < its.length; i++) { if (!(its[i] instanceof Group)) { fail("Objeto " + a.ids[i] + " nao e grupo."); } its[i].ungroup(); }
            return { ungrouped: its.length };
        }
        if (a.action === "distribute_h") { d.distribute(its, DistributeOptions.HORIZONTAL_SPACE, AlignDistributeBounds[pick(ref, a.relative_to, "relative_to")]); }
        else if (a.action === "distribute_v") { d.distribute(its, DistributeOptions.VERTICAL_SPACE, AlignDistributeBounds[pick(ref, a.relative_to, "relative_to")]); }
        else { d.align(its, AlignOptions[pick(H, a.action, "action")], AlignDistributeBounds[pick(ref, a.relative_to, "relative_to")]); }
        g = [];
        for (i = 0; i < its.length; i++) { g.push({ id: its[i].id, box: fromBounds(its[i].geometricBounds) }); }
        return { items: g };
    },
    set_text: function (a) {
        var d = docOf(), f = frameAt(d, a.frame_id), i;
        // Valida os estilos antes de apagar o texto existente.
        for (i = 0; i < a.blocks.length; i++) { if (a.blocks[i].style) { paraStyle(d, a.blocks[i].style); } }
        if (a.mode === "replace") { f.parentStory.contents = ""; }
        writeBlocks(d, f.parentStory, a.blocks);
        return frameStatus(f);
    },
    flow_text: function (a) {
        var d = docOf(), first = frameAt(d, a.frame_id), cur, page, next, nf, created = [], n = 0, guard = false, tp, side;
        cur = first;
        while (cur.nextTextFrame) { cur = cur.nextTextFrame; }
        tp = cur.textFramePreferences;
        while (cur.overflows && n < a.max_pages) {
            page = cur.parentPage;
            if (!page) { fail("O quadro final esta fora das paginas."); }
            if (a.use_existing_pages && page.documentOffset + 1 < d.pages.length) { next = d.pages[page.documentOffset + 1]; }
            else {
                next = d.pages.add(LocationOptions.AFTER, page);
                if (a.master) { next.appliedMaster = masterAt(d, a.master); }
                else { next.appliedMaster = page.appliedMaster; }
                side = page.marginPreferences;
                setMargins(next, { top: side.top, bottom: side.bottom, inner: side.left, outer: side.right }, side.columnCount, side.columnGutter);
            }
            nf = next.textFrames.add(undefined, undefined, undefined, { geometricBounds: toBounds(marginBox(next)) });
            nf.textFramePreferences.textColumnCount = tp.textColumnCount;
            nf.textFramePreferences.textColumnGutter = tp.textColumnGutter;
            cur.nextTextFrame = nf;
            n++;
            created.push(frameStatus(nf));
            if (nf.characters.length === 0) {
                if (guard) { break; } // duas paginas vazias seguidas: algo nao cabe em pagina nenhuma
                guard = true;
            } else { guard = false; }
            cur = nf;
        }
        return { created: created, overset: cur.overflows, page_count: d.pages.length };
    },
    table: function (a) {
        var d = docOf(), f = frameAt(d, a.frame_id), s = f.parentStory, t, i, j, flat = [], cols = a.rows[0].length, cells, cell, header = a.header ? 1 : 0, avail, sum = 0, w;
        for (i = 0; i < a.rows.length; i++) { for (j = 0; j < cols; j++) { flat.push(a.rows[i][j]); } }
        if (s.characters.length > 0) { s.insertionPoints[-1].contents = "\r"; }
        t = s.insertionPoints[-1].tables.add(undefined, undefined, { headerRowCount: header, bodyRowCount: a.rows.length - header, columnCount: cols });
        t.contents = flat;
        avail = fromBounds(f.geometricBounds).w;
        w = a.column_widths_mm;
        if (!w) { w = []; for (j = 0; j < cols; j++) { w.push(1); } }
        for (j = 0; j < cols; j++) { sum += w[j]; }
        for (j = 0; j < cols; j++) { t.columns[j].width = a.column_widths_mm ? w[j] : avail * w[j] / sum; }
        cells = t.cells.everyItem();
        cells.topInset = a.inset_mm; cells.bottomInset = a.inset_mm; cells.leftInset = a.inset_mm; cells.rightInset = a.inset_mm;
        cells.verticalJustification = VerticalJustification.CENTER_ALIGN;
        inPoints(function () {
            // So fios horizontais: tabela limpa, sem grade.
            cells.leftEdgeStrokeWeight = 0; cells.rightEdgeStrokeWeight = 0;
            cells.topEdgeStrokeWeight = 0; cells.bottomEdgeStrokeWeight = a.rule_pt;
        });
        if (a.rule_color && a.rule_pt > 0) { cells.bottomEdgeStrokeColor = swatchAt(d, a.rule_color); }
        for (i = 0; i < t.rows.length; i++) {
            for (j = 0; j < cols; j++) {
                cell = t.rows[i].cells[j];
                w = i < header ? a.header_style : (a.column_styles ? a.column_styles[j] : a.body_style);
                if (w) { cell.texts[0].applyParagraphStyle(paraStyle(d, w), true); }
                if (i < header && a.header_fill) { cell.fillColor = swatchAt(d, a.header_fill); }
            }
            if (i >= header && a.zebra_fill && (i - header) % 2 === 1) {
                t.rows[i].cells.everyItem().fillColor = swatchAt(d, a.zebra_fill);
                t.rows[i].cells.everyItem().fillTint = a.zebra_tint;
            }
        }
        return { rows: t.rows.length, columns: cols, width: round(t.width), frame_width: avail, frame: frameStatus(f) };
    },
    find_replace: function (a) {
        var d = docOf();
        return grepRun(d, storyTarget(d, a.frame_id), a.find, a.replace, a.dry_run, a);
    },
    cleanup: function (a) {
        var d = docOf(), t = storyTarget(d, a.frame_id), out = [], i, r;
        for (i = 0; i < a.rules.length; i++) {
            r = grepRun(d, t, a.rules[i].find, a.rules[i].change, a.dry_run, null);
            if (r.count) { out.push({ rule: a.rules[i].name, count: r.count, samples: r.samples }); }
        }
        return { dry_run: a.dry_run, changes: out };
    },
    toc: function (a) {
        var d = docOf(), ts = d.tocStyles.itemByName(a.name), p = pageAt(d, a.page), i, e, st, b = boxFor(p, a), f;
        if (ts.isValid) { ts.remove(); }
        ts = d.tocStyles.add({ name: a.name, title: a.title });
        if (a.title_style) { ts.titleStyle = paraStyle(d, a.title_style); }
        for (i = 0; i < a.entries.length; i++) {
            paraStyle(d, a.entries[i].source_style);
            e = ts.tocStyleEntries.add(a.entries[i].source_style, { level: i + 1, separator: "^t" });
            e.formatStyle = paraStyle(d, a.entries[i].toc_style);
        }
        st = d.createTOC(ts, false, undefined, [b.x, b.y], false)[0];
        f = st.textContainers[0];
        if (p.documentOffset !== f.parentPage.documentOffset) { f.move(p); }
        f.geometricBounds = toBounds(b);
        return { frame: frameStatus(f), text: String(st.contents).slice(0, 500) };
    },
    links: function (a) {
        var d = docOf(), i, l, done = [];
        for (i = 0; i < d.links.length; i++) {
            l = d.links[i];
            if (a.name && l.name === a.name) { l.relink(File(a.path)); done.push(a.path); }
            else if (!a.name && l.status === LinkStatus.LINK_OUT_OF_DATE) { l.update(); done.push(l.name); }
        }
        if (a.name && !done.length) { fail("Nenhum link chamado '" + a.name + "'."); }
        return { updated: done };
    },
    merge: function (a) {
        var d = docOf(), tpl = pageList(d, a.template_pages), out = [], i, j, k, f, np, items, rec, start, missing = {};
        function esc(s) { return String(s).replace(/\^/g, "^^").replace(/\r?\n/g, "^n"); }
        app.findTextPreferences = NothingEnum.NOTHING;
        app.changeTextPreferences = NothingEnum.NOTHING;
        try {
            for (i = 0; i < a.records.length; i++) {
                rec = a.records[i];
                start = d.pages.length + 1;
                for (j = 0; j < tpl.length; j++) {
                    np = tpl[j].duplicate(LocationOptions.AT_END);
                    items = np.allPageItems;
                    for (k = 0; k < items.length; k++) {
                        if (items[k] instanceof TextFrame) {
                            for (f in rec) {
                                if (!rec.hasOwnProperty(f)) { continue; }
                                app.findTextPreferences.findWhat = "<<" + f + ">>";
                                app.changeTextPreferences.changeTo = esc(rec[f]);
                                items[k].parentStory.changeText(false);
                            }
                            f = String(items[k].parentStory.contents).match(/<<[^<>\r]+>>/);
                            if (f) { missing[f[0]] = true; }
                            if (items[k].overflows) { out.push({ record: i + 1, warning: "texto excedente no quadro " + items[k].id }); }
                        } else {
                            f = String(items[k].label).match(/^<<(.+)>>$/);
                            if (f && rec.hasOwnProperty(f[1])) { placeImage(items[k], rec[f[1]], "fill"); }
                        }
                    }
                }
                out.push({ record: i + 1, first_page: start, last_page: d.pages.length });
            }
        } finally {
            app.findTextPreferences = NothingEnum.NOTHING;
            app.changeTextPreferences = NothingEnum.NOTHING;
        }
        items = [];
        for (f in missing) { if (missing.hasOwnProperty(f)) { items.push(f); } }
        return { results: out, unfilled_fields: items, page_count: d.pages.length };
    },
    audit: function (a) { return auditDoc(docOf(), a); },
    preflight: function (a) {
        var d = docOf(), prof, pr, done, r, i, out = [], res;
        prof = a.profile ? app.preflightProfiles.itemByName(a.profile) : app.preflightProfiles[0];
        if (!prof.isValid) { fail("Perfil '" + a.profile + "' nao existe. Existentes: " + join(names(app.preflightProfiles))); }
        pr = app.preflightProcesses.add(d, prof);
        try {
            done = pr.waitForProcess(60);
            res = pr.processResults;
            r = pr.aggregatedResults;
            if (r && r[2]) { for (i = 0; i < r[2].length && i < 100; i++) { out.push({ item_id: r[2][i][0], error: r[2][i][1], page: String(r[2][i][2]), info: String(r[2][i][3]) }); } }
            return { profile: prof.name, finished: done, clean: res === "None", results: out };
        } finally { pr.remove(); }
    },
    render: function (a) {
        var d = docOf(), p = pageAt(d, a.page), e = app.pngExportPreferences, s = pageSize(p), old = {}, k, res, longest,
            keys = ["pngExportRange", "pageString", "exportResolution", "pngQuality", "pngColorSpace", "useDocumentBleeds", "exportingSpread", "antiAlias"];
        if (p.parent instanceof MasterSpread) { fail("Mestre nao pode ser renderizado direto; renderize uma pagina que o use."); }
        for (k = 0; k < keys.length; k++) { try { old[keys[k]] = e[keys[k]]; } catch (e0) { } }
        longest = Math.max(a.spread ? s.w * p.parent.pages.length : s.w, s.h) + (a.bleed ? 6 : 0);
        res = Math.max(20, Math.min(600, Math.round(a.max_px / (longest / 25.4))));
        try {
            e.pngExportRange = PNGExportRangeEnum.EXPORT_RANGE;
            e.pageString = "+" + (p.documentOffset + 1);
            e.exportResolution = res;
            e.pngQuality = PNGQualityEnum.HIGH;
            e.pngColorSpace = PNGColorSpaceEnum.RGB;
            e.antiAlias = true;
            e.useDocumentBleeds = a.bleed;
            e.exportingSpread = a.spread;
            d.exportFile(ExportFormat.PNG_FORMAT, File(a.path), false);
        } finally {
            for (k in old) { if (old.hasOwnProperty(k)) { try { e[k] = old[k]; } catch (e2) { } } }
        }
        return { page: a.page, ppi: res, size_mm: s };
    },
    export_file: function (a) {
        var d = docOf(), f = File(a.path), preset, tmp = null, old;
        if (a.format === "idml") { d.exportFile(ExportFormat.INDESIGN_MARKUP, f, false); }
        else if (a.format === "epub") { d.exportFile(ExportFormat.EPUB, f, false); }
        else {
            preset = a.preset ? app.pdfExportPresets.itemByName(a.preset) : app.pdfExportPresets[0];
            if (!preset.isValid) { fail("Predefinicao '" + a.preset + "' nao existe. Existentes: " + join(names(app.pdfExportPresets))); }
            old = app.pdfExportPreferences.pageRange;
            try {
                if (a.crop_marks || a.bleed) {
                    // Copia temporaria: nunca altera a predefinicao do usuario.
                    tmp = preset.duplicate();
                    tmp.name = "indesign_mcp_" + new Date().getTime();
                    tmp.useDocumentBleedWithPDF = a.bleed;
                    tmp.cropMarks = a.crop_marks;
                    if (a.crop_marks) { inPoints(function () { tmp.pageMarksOffset = 8.504; }); }
                }
                app.pdfExportPreferences.pageRange = a.page_range ? a.page_range : PageRange.ALL_PAGES;
                d.exportFile(ExportFormat.PDF_TYPE, f, false, tmp || preset);
            } finally {
                app.pdfExportPreferences.pageRange = old;
                if (tmp) { tmp.remove(); }
            }
        }
        return { preset: preset ? preset.name : null };
    },
    package_doc: function (a) {
        var d = docOf();
        if (!d.saved || d.modified) { fail("Salve o documento antes de empacotar."); }
        return { ok: d.packageForPrint(File(a.folder), true, true, true, true, false, a.ignore_errors, true, true, true, "", false, "") };
    },
    undo: function (a) {
        // So desfaz passos criados por este servidor; para no primeiro passo manual do usuario.
        var d = docOf(), done = [], n = "";
        while (done.length < a.steps && d.undoHistory.length) {
            n = String(d.undoName);
            if (n.indexOf("MCP: ") !== 0) { break; }
            d.undo();
            if (n !== READ_STEP) { done.push(n); }
        }
        if (!done.length) { fail("O ultimo passo ('" + n + "') nao foi feito por este servidor; nada foi desfeito."); }
        return { undone: done };
    },
    run_script: function (a) {
        var r = app.doScript(a.code, ScriptLanguage.JAVASCRIPT);
        return { result: r === undefined ? null : r };
    }
};

// ---------- entrada ----------
// Funcoes que nao usam coordenadas: nao tocam na regua, logo nao criam passo de desfazer nem marcam o documento como alterado.
var NO_GEOMETRY = {
    status: 1, fonts: 1, new_document: 1, open: 1, activate: 1, save: 1, close: 1, undo: 1, render: 1, export_file: 1, package_doc: 1, preflight: 1
};
// request = {fn, args, undo: nome do passo ou null}
function dispatch(request) {
    var out, unit = app.scriptPreferences.measurementUnit, level = app.scriptPreferences.userInteractionLevel, d = null, ro, zp, step = request.undo;
    function work() {
        try {
            if (ro) { d.viewPreferences.rulerOrigin = RulerOrigin.PAGE_ORIGIN; }
            if (zp) { d.zeroPoint = [0, 0]; }
            out = { ok: true, data: API[request.fn](request.args) };
        } catch (e) { out = { ok: false, error: e.message, line: e.line }; }
        finally {
            // Dentro do mesmo passo de desfazer que a edicao.
            if (d && d.isValid) {
                if (zp) { d.zeroPoint = zp; }
                if (ro) { d.viewPreferences.rulerOrigin = ro; }
            }
        }
    }
    try {
        app.scriptPreferences.userInteractionLevel = UserInteractionLevels.NEVER_INTERACT;
        app.scriptPreferences.measurementUnit = MeasurementUnits.MILLIMETERS;
        if (app.documents.length && !NO_GEOMETRY.hasOwnProperty(request.fn)) {
            d = app.activeDocument;
            ro = d.viewPreferences.rulerOrigin;
            zp = d.zeroPoint;
            if (ro === RulerOrigin.PAGE_ORIGIN) { ro = null; }
            if (Number(zp[0]) === 0 && Number(zp[1]) === 0) { zp = null; }
            if ((ro || zp) && !step) { step = READ_STEP; }
        }
        if (step) { app.doScript(work, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.ENTIRE_SCRIPT, step); }
        else { work(); }
    } catch (e) { out = { ok: false, error: e.message, line: e.line }; }
    finally {
        app.scriptPreferences.measurementUnit = unit;
        app.scriptPreferences.userInteractionLevel = level;
    }
    return toJson(out);
}
