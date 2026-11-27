//! Instruction handlers.
//!
//! One file per instruction so the account validation for each entrypoint can be
//! read in isolation. `lib.rs` only dispatches.

// The globs below are load-bearing: `#[derive(Accounts)]` generates a
// `__client_accounts_<struct>` module inside each instruction module, and
// `#[program]` looks for it at `crate::__client_accounts_<struct>`. Re-exporting
// each module by name would leave those generated modules unreachable, so the
// whole module comes up - which also brings up ten `handler` functions that
// collide on name. Nothing is ambiguously resolved in practice: `lib.rs` always
// calls `instructions::<module>::handler` qualified.
#![allow(ambiguous_glob_reexports)]

pub mod close_circle;
pub mod commit_rotation;
pub mod contribute;
pub mod create_circle;
pub mod execute_payout;
pub mod init_agent_policy;
pub mod join_circle;
pub mod mark_late;
pub mod settle_debt;
pub mod start_circle;

pub use close_circle::*;
pub use commit_rotation::*;
pub use contribute::*;
pub use create_circle::*;
pub use execute_payout::*;
pub use init_agent_policy::*;
pub use join_circle::*;
pub use mark_late::*;
pub use settle_debt::*;
pub use start_circle::*;
