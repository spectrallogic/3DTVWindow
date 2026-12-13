export function startHome(root: HTMLElement): void {
  document.body.dataset.view = "home";
  root.innerHTML = `
    <main class="home">
      <p class="eyebrow">A window, not a screen</p>
      <h1>3DTVWindow</h1>
      <p class="lede">Head-tracked parallax for an 85-inch TV. The phone watches your eyes. The TV becomes a real opening into a 3D world.</p>
      <div class="home-actions">
        <a class="primary" href="/tv">Open the TV</a>
        <a href="/phone">Open the phone</a>
      </div>
      <ol class="home-steps">
        <li>Run this on the computer connected to the TV, then open <strong>/tv</strong> fullscreen.</li>
        <li>On the first visit, accept the self-signed certificate: Advanced, then proceed anyway.</li>
        <li>Scan the QR code. Rest the phone at the bottom-center of the TV, camera toward you.</li>
      </ol>
    </main>
  `;
}
