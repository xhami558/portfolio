export function handleTheme() {
  document.querySelectorAll('.theme-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.body.classList.toggle('theme-dark');
    });
  });
}
