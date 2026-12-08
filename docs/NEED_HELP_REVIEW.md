# Need Help Feature Review

## Finding

The sidebar's “Need a hand?” / “Visit help center” block is a visual placeholder. The “Visit help center” control is a native button with no `onClick`, form action, link target, or associated state. Clicking it does not navigate, open a panel, or submit a request; it only receives normal browser focus/press behavior and its CSS hover styling.

## Current behavior and role coverage

`SidebarContents` in `client/src/components/layout/AppLayout.jsx` renders the help block after the role-specific navigation. The same `SidebarContents` component is used for Admin, Manager, Employee (`USER`), and the guest/preview layout. It does not receive or inspect the current role. The help block therefore looks and behaves identically for all roles.

Role-specific navigation elsewhere is implemented through `ROLE_NAVIGATION` in `client/src/constants/roles.js` and guarded routes in `client/src/routes/AppRoutes.jsx`; neither defines a help destination or support behavior. The help block is also rendered in the mobile navigation drawer. Because its button has no handler, it does not trigger the drawer's `onNavigate` close behavior.

## Implemented and missing

Implemented:

- A static help icon, “Need a hand?” heading, short workspace message, and “Visit help center” button.
- Shared visual treatment in the sidebar for every role and guest preview.

Missing:

- A click handler, `Link`/`NavLink`, URL, route, panel, modal, or help page.
- FAQ, user guide, onboarding, troubleshooting, or searchable help content.
- Support contact form, ticket submission, email link, or support workflow.
- Help/support backend route, controller, service, model, or API client integration.
- Role-specific instructions or accessibility behavior beyond native button focus.

The application does have `OrganizationSettings.companyDetails.contactEmail` and `contactPhone`, but those are organization profile fields, not a help/support workflow. They do not make the sidebar control functional and should not be presented as support contacts without a product decision about their meaning and visibility.

## Files inspected

- `client/src/components/layout/AppLayout.jsx` — owns the sidebar footer and renders the inert button.
- `client/src/constants/roles.js` — defines role-specific main navigation; no help item or destination exists.
- `client/src/routes/AppRoutes.jsx` — defines application pages and role guards; there is no Help/FAQ/support route.
- `server/src/app.js` and `server/src/routes/` — mount the available API routers; no support router is mounted.
- `server/src/controllers/`, `server/src/services/`, and `server/src/models/` — no support/ticket implementation was found.
- `client/src/components/ui/Icon.jsx` — provides the generic help icon used by the placeholder; it has no feature behavior.

## Recommended implementation

For an initial implementation, add a Help page with role-aware sections for Admin, Manager, and Employee, covering the workflows already present in the app. Add an authenticated `/help` route accessible to all three roles, make the sidebar control a real `NavLink`, and close the mobile drawer after navigation. Include a compact FAQ/search over bundled help content and clear links back to relevant features. Keep any external documentation URL in configuration rather than inventing one in the component.

If users need to contact support, first define the destination and expected handling. A simple configured email link may be sufficient; a ticket form would require an explicit backend contract, validation, authorization, persistence/retention policy, and notification/ownership rules. Do not make organization contact details implicitly serve as technical support contacts. Role-specific help content should explain only actions that each role can perform, while existing route guards remain the authorization boundary.

No application files were changed during this inspection. No live API testing was performed.
