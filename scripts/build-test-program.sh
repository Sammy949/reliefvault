#!/usr/bin/env bash
# LiteSVM releases on the solana 3.x crates (which Anchor 1.2 uses by default) cannot
# load SBPF v3 binaries. Tests run against an SBPF v2 build of the same source;
# the devnet deployment uses the default v3 build from `anchor build`.
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build-sbf --manifest-path programs/reliefvault/Cargo.toml --arch v2 --sbf-out-dir target/test-deploy
