// ハンバーガーメニューの開閉とフッターの年号表示を行う

document.addEventListener("DOMContentLoaded", () => {
  const navToggle = document.querySelector(".nav-toggle");
  const navList = document.querySelector(".nav-list");

  if (navToggle && navList) {
    navToggle.addEventListener("click", () => {
      navList.classList.toggle("is-open");
    });

    // メニュー内のリンクをタップしたら自動で閉じる
    navList.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        navList.classList.remove("is-open");
      });
    });
  }

  const yearEl = document.querySelector("[data-year]");
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  setupWorkFilter();
  glueParagraphEnds();
});

// 「業務の自動化・AIの見本」を種類でしぼる。最初はおすすめだけを見せる
function setupWorkFilter() {
  const group = document.getElementById("works-automation");
  const filter = group && group.querySelector(".work-filter");
  if (!filter) return;

  const buttons = [...filter.querySelectorAll("button")];
  const cards = [...group.querySelectorAll(".work-card")];
  const more = group.querySelector(".work-more");
  const STORE_KEY = "work-filter";

  const show = (kind) => {
    cards.forEach((card) => {
      card.hidden = kind !== "all" && !card.dataset.kind.split(" ").includes(kind);
    });
    buttons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.filter === kind));
    });
    more.textContent =
      kind === "all" ? "おすすめだけにもどす" : `見本を全部見る（${cards.length}個）`;
    // 作品ページから戻ったときに、同じ種類を出すために覚えておく
    try {
      sessionStorage.setItem(STORE_KEY, kind);
    } catch {}
  };

  buttons.forEach((button) => {
    button.addEventListener("click", () => show(button.dataset.filter));
  });
  more.addEventListener("click", () => {
    const back = buttons.find((b) => b.dataset.filter === "all").getAttribute("aria-pressed") === "true";
    show(back ? "pick" : "all");
    // 短くなったときに画面の場所を見失わないよう、見出しまで戻す
    if (back) group.scrollIntoView();
  });

  let saved = null;
  try {
    saved = sessionStorage.getItem(STORE_KEY);
  } catch {}
  filter.hidden = false;
  more.parentElement.hidden = false;
  show(buttons.some((b) => b.dataset.filter === saved) ? saved : "pick");
}

// 作品ページの文章で、最後の行が「す。」のように1〜3文字だけにならないよう、
// 文末の4文字を改行しないひとまとまり（.end-glue）にする
function glueParagraphEnds() {
  const GLUE_LENGTH = 4;
  const targets = document.querySelectorAll(
    ".work-hero-lead, .work-content p, .work-content li"
  );

  targets.forEach((el) => {
    // いちばん最後の、文字が入っているテキストを探す
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let lastText = null;
    let node;
    while ((node = walker.nextNode())) {
      if (node.data.trim()) lastText = node;
    }
    if (!lastText) return;

    // すでに改行しない指定の中にある文字は触らない
    if (lastText.parentElement.closest(".end-glue, .nw, .voice-app")) return;

    const text = lastText.data.replace(/\s+$/, "");
    // 短い文は1行に収まるので何もしない
    if (text.length < GLUE_LENGTH * 2) return;

    const cut = text.length - GLUE_LENGTH;
    const glue = document.createElement("span");
    glue.className = "end-glue";
    glue.textContent = text.slice(cut);

    const parent = lastText.parentNode;
    parent.insertBefore(document.createTextNode(text.slice(0, cut)), lastText);
    parent.insertBefore(glue, lastText);
    parent.removeChild(lastText);
  });
}
