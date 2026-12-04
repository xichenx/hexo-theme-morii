import statsSql from '../stats.sql';
import css from './dashboard.css';
import { createDashboard } from './dashboard.mjs';
import { withGitHubLogin } from './auth.mjs';

export default withGitHubLogin(createDashboard(statsSql, css));
