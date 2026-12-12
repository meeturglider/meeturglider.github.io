/**
 * hari.is-a.dev — "Leave a note" dialog.
 *
 * A standalone pop-up, opened from the header button and from the ✎ in
 * Dory's chat. Notes go to the tracker worker's /note endpoint through
 * window.__tracker (js/tracker.js).
 */

const SENT_CLOSE_MS = 2200;

let openDialog = null;

export function openNoteDialog() {
    openDialog?.();
}

export function initNoteDialog() {

    const dialog = document.getElementById("noteDialog");
    const form = document.getElementById("noteForm");
    const name = document.getElementById("noteName");
    const company = document.getElementById("noteCompany");
    const text = document.getElementById("noteText");
    const status = document.getElementById("noteStatus");
    const submit = document.getElementById("noteSubmit");

    if (!dialog || !form || !name || !text) return;

    let lastFocus = null;
    let closeTimer = null;

    function setStatus(message, kind) {
        if (!status) return;
        status.textContent = message || "";
        status.hidden = !message;
        status.classList.toggle("is-error", kind === "error");
    }

    openDialog = () => {
        if (dialog.open) return;
        lastFocus = document.activeElement;
        clearTimeout(closeTimer);
        setStatus("");
        form.classList.remove("is-sent");
        dialog.showModal();
        name.focus();
    };

    document.getElementById("headerNote")?.addEventListener("click", openDialog);
    document.getElementById("noteClose")?.addEventListener("click", () => dialog.close());
    document.getElementById("noteCancel")?.addEventListener("click", () => dialog.close());

    /* Click on the dimmed backdrop closes the dialog. */
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
    });

    dialog.addEventListener("close", () => {
        clearTimeout(closeTimer);
        lastFocus?.focus?.();
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const who = name.value.trim();
        const note = text.value.trim();
        if (!who) { name.value = ""; name.focus(); return; }
        if (!note) { text.value = ""; text.focus(); return; }

        if (submit) submit.disabled = true;
        setStatus("Sending…");

        const sent = window.__tracker
            ? await window.__tracker.postNote({
                name: who,
                company: company?.value.trim() || null,
                note: note
            })
            : false;

        if (submit) submit.disabled = false;

        if (sent) {
            form.reset();
            form.classList.add("is-sent");
            setStatus("Thanks! Your note reached Hari 💙");
            closeTimer = setTimeout(() => dialog.close(), SENT_CLOSE_MS);
        } else {
            setStatus("Your note didn't go through. Please try again in a moment.", "error");
        }
    });
}
