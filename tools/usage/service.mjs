import receiver from './worker.mjs';
import dashboard from './dashboard/worker.mjs';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/' || pathname.startsWith('/auth/')) {
      return dashboard.fetch(request, env);
    }
    return receiver.fetch(request, env);
  }
};
