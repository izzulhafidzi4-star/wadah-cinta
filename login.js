(() => {
  "use strict";

  const supabase = window.WADAH_CINTA_SUPABASE;
  const USER_EMAILS = {
    HAFIDZI: "izzulhafidzi4@gmail.com",
    NAYLA: "nayla4@gmail.com",
  };

  const form = document.getElementById("loginForm");
  const usernameInput = document.getElementById("usernameInput");
  const passwordInput = document.getElementById("passwordInput");
  const message = document.getElementById("loginMessage");

  async function redirectAuthenticatedUser() {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session) window.location.replace("index.html");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const username = usernameInput.value.trim().toUpperCase();
    const email = USER_EMAILS[username];
    if (!email) {
      message.textContent = "Nama pengguna belum sesuai.";
      passwordInput.value = "";
      passwordInput.focus();
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: passwordInput.value,
    });

    if (!error) {
      window.location.replace("index.html");
      return;
    }

    message.textContent =
      "Nama pengguna atau kata sandi belum sesuai.";
    passwordInput.value = "";
    passwordInput.focus();
  });

  redirectAuthenticatedUser();
})();
