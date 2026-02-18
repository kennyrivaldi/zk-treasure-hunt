#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, contracterror, symbol_short, token, Address, Bytes,
    BytesN, Env, log,
};

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    GameOver = 3,
    SpotAlreadyDug = 4,
    Unauthorized = 5,
    InvalidProof = 6,
    CommitmentMismatch = 7,
    InsufficientDeposit = 8,
}

// ---------------------------------------------------------------------------
// Storage keys
// ---------------------------------------------------------------------------

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Admin,
    XlmToken,
    CommitmentHash,
    Pot,
    DigCount,
    TreasureFound,
    Winner,
    // Per-spot dig record keyed by (guess_x, guess_y).
    Dig(u32, u32),
    // Per-player total dig count.
    PlayerDigs(Address),
}

// ---------------------------------------------------------------------------
// Stored structs
// ---------------------------------------------------------------------------

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DigRecord {
    pub player: Address,
    pub guess_x: u32,
    pub guess_y: u32,
    pub distance: u32,
    pub dig_number: u32,
    pub proof_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GameState {
    pub pot: i128,
    pub dig_count: u32,
    pub treasure_found: bool,
    pub has_winner: bool,
    pub winner: Address,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DIG_COST_STROOPS: i128 = 10_000_000; // 1 XLM = 10^7 stroops

fn must_init(env: &Env) -> Result<(), Error> {
    if !env.storage().instance().has(&DataKey::Admin) {
        return Err(Error::NotInitialized);
    }
    Ok(())
}

fn get_admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

fn is_game_over(env: &Env) -> bool {
    env.storage()
        .instance()
        .get(&DataKey::TreasureFound)
        .unwrap_or(false)
}

/// Verify the ZK proof.
///
/// Full UltraHonk verification inside Soroban WASM would exceed compute
/// budgets today, so we use the standard "trusted verifier" pattern:
///
///   1. The backend verifies the Noir proof off-chain using Barretenberg.
///   2. Only the admin (= the verifier server) may call `dig`.
///   3. The proof bytes are hashed and stored on-chain for auditability.
///   4. A `commitment_check` field lets the contract confirm the proof was
///      generated against the correct committed treasure location.
///
/// When Soroban adds a native host function for pairing-based proof
/// verification (similar to EVM's ecPairing precompile), the full proof
/// can be verified on-chain without a trusted party.
fn verify_proof(
    env: &Env,
    proof_bytes: &Bytes,
    commitment_check: &BytesN<32>,
) -> Result<BytesN<32>, Error> {
    // Confirm the commitment the prover used matches what's stored on-chain.
    let stored: BytesN<32> = env
        .storage()
        .instance()
        .get(&DataKey::CommitmentHash)
        .unwrap();
    if *commitment_check != stored {
        return Err(Error::CommitmentMismatch);
    }

    // Reject obviously empty proofs.
    if proof_bytes.len() == 0 {
        return Err(Error::InvalidProof);
    }

    // Hash the raw proof for on-chain storage / event audit trail.
    let proof_hash: BytesN<32> = env.crypto().sha256(proof_bytes).into();
    Ok(proof_hash)
}

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

#[contract]
pub struct TreasureHuntContract;

#[contractimpl]
impl TreasureHuntContract {
    // ── Initialise ───────────────────────────────────────────────────────

    /// Called once to set up the game.
    ///
    /// * `admin`           – address that acts as the ZK verifier / game master.
    /// * `xlm_token`       – SAC address for native XLM.
    /// * `commitment_hash` – SHA-256(secret_x || secret_y); committed treasure.
    /// * `seed_pot`        – initial pot in stroops deposited by admin.
    pub fn initialize(
        env: Env,
        admin: Address,
        xlm_token: Address,
        commitment_hash: BytesN<32>,
        seed_pot: i128,
    ) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(Error::AlreadyInitialized);
        }

        admin.require_auth();

        // Transfer seed pot from admin into the contract.
        if seed_pot > 0 {
            token::Client::new(&env, &xlm_token).transfer(
                &admin,
                &env.current_contract_address(),
                &seed_pot,
            );
        }

        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::XlmToken, &xlm_token);
        env.storage()
            .instance()
            .set(&DataKey::CommitmentHash, &commitment_hash);
        env.storage().instance().set(&DataKey::Pot, &seed_pot);
        env.storage().instance().set(&DataKey::DigCount, &0u32);
        env.storage()
            .instance()
            .set(&DataKey::TreasureFound, &false);

        log!(&env, "Game initialized, seed pot = {} stroops", seed_pot);

        Ok(())
    }

    // ── Dig ──────────────────────────────────────────────────────────────

    /// Submit a dig that has been verified off-chain by the admin.
    ///
    /// * `player`           – the account that is digging (must auth + pay 1 XLM).
    /// * `guess_x`, `guess_y` – public inputs from the ZK proof.
    /// * `distance`         – public output from the ZK proof (Manhattan distance).
    /// * `proof_bytes`      – raw proof blob (hashed & stored for audit).
    /// * `commitment_check` – the commitment hash the proof was computed against.
    pub fn dig(
        env: Env,
        player: Address,
        guess_x: u32,
        guess_y: u32,
        distance: u32,
        proof_bytes: Bytes,
        commitment_check: BytesN<32>,
    ) -> Result<DigRecord, Error> {
        must_init(&env)?;

        let admin = get_admin(&env);
        admin.require_auth();
        player.require_auth();

        if is_game_over(&env) {
            return Err(Error::GameOver);
        }

        // Prevent double-digging the same spot.
        let spot_key = DataKey::Dig(guess_x, guess_y);
        if env.storage().persistent().has(&spot_key) {
            return Err(Error::SpotAlreadyDug);
        }

        // Verify proof integrity & commitment.
        let proof_hash = verify_proof(&env, &proof_bytes, &commitment_check)?;

        // Player deposits 1 XLM into the contract.
        let xlm: Address = env.storage().instance().get(&DataKey::XlmToken).unwrap();
        token::Client::new(&env, &xlm).transfer(
            &player,
            &env.current_contract_address(),
            &DIG_COST_STROOPS,
        );

        // Update counters.
        let mut dig_count: u32 = env
            .storage()
            .instance()
            .get(&DataKey::DigCount)
            .unwrap_or(0);
        dig_count += 1;

        let pot: i128 = env.storage().instance().get(&DataKey::Pot).unwrap_or(0)
            + DIG_COST_STROOPS;

        env.storage().instance().set(&DataKey::DigCount, &dig_count);
        env.storage().instance().set(&DataKey::Pot, &pot);

        // Player dig counter.
        let player_key = DataKey::PlayerDigs(player.clone());
        let player_digs: u32 = env.storage().persistent().get(&player_key).unwrap_or(0);
        env.storage()
            .persistent()
            .set(&player_key, &(player_digs + 1));

        // Build record.
        let record = DigRecord {
            player: player.clone(),
            guess_x,
            guess_y,
            distance,
            dig_number: dig_count,
            proof_hash: proof_hash.clone(),
        };

        env.storage().persistent().set(&spot_key, &record);

        // ── Treasure found! ──────────────────────────────────────────────
        if distance == 0 {
            env.storage()
                .instance()
                .set(&DataKey::TreasureFound, &true);
            env.storage().instance().set(&DataKey::Winner, &player);

            // Pay out the entire pot to the winner.
            token::Client::new(&env, &xlm).transfer(
                &env.current_contract_address(),
                &player,
                &pot,
            );

            env.storage().instance().set(&DataKey::Pot, &0i128);

            env.events().publish(
                (symbol_short!("win"),),
                (player, pot, dig_count),
            );

            log!(&env, "TREASURE FOUND! Pot of {} paid out.", pot);
        } else {
            env.events().publish(
                (symbol_short!("dig"),),
                (player, distance, dig_count, proof_hash),
            );
        }

        Ok(record)
    }

    // ── Read-only queries ────────────────────────────────────────────────

    /// Current pot size in stroops.
    pub fn get_pot(env: Env) -> i128 {
        env.storage().instance().get(&DataKey::Pot).unwrap_or(0)
    }

    /// Full game state snapshot.
    pub fn get_game_state(env: Env) -> Result<GameState, Error> {
        must_init(&env)?;

        let treasure_found: bool = is_game_over(&env);
        let (has_winner, winner) = if treasure_found {
            (
                true,
                env.storage()
                    .instance()
                    .get::<DataKey, Address>(&DataKey::Winner)
                    .unwrap(),
            )
        } else {
            (false, get_admin(&env)) // placeholder; has_winner = false signals no winner yet
        };

        Ok(GameState {
            pot: env.storage().instance().get(&DataKey::Pot).unwrap_or(0),
            dig_count: env
                .storage()
                .instance()
                .get(&DataKey::DigCount)
                .unwrap_or(0),
            treasure_found,
            has_winner,
            winner,
        })
    }

    /// The committed treasure hash.
    pub fn get_commitment(env: Env) -> Result<BytesN<32>, Error> {
        must_init(&env)?;
        Ok(env
            .storage()
            .instance()
            .get(&DataKey::CommitmentHash)
            .unwrap())
    }

    /// Total digs by a specific player.
    pub fn get_player_digs(env: Env, player: Address) -> u32 {
        env.storage()
            .persistent()
            .get(&DataKey::PlayerDigs(player))
            .unwrap_or(0)
    }

    /// Look up a specific dig by grid coordinates.
    pub fn get_dig(env: Env, guess_x: u32, guess_y: u32) -> Result<DigRecord, Error> {
        must_init(&env)?;
        env.storage()
            .persistent()
            .get(&DataKey::Dig(guess_x, guess_y))
            .ok_or(Error::NotInitialized)
    }

    /// Total number of digs in this game.
    pub fn get_dig_count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::DigCount)
            .unwrap_or(0)
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;
    use soroban_sdk::{vec, Env};

    fn setup_env() -> (Env, Address, TreasureHuntContractClient<'static>) {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(TreasureHuntContract, ());
        let client = TreasureHuntContractClient::new(&env, &contract_id);
        let admin = Address::generate(&env);
        (env, admin, client)
    }

    #[test]
    fn test_initialize() {
        let (env, admin, client) = setup_env();
        let xlm = env.register_stellar_asset_contract_v2(admin.clone()).address();
        let commitment = BytesN::from_array(&env, &[0xAB; 32]);

        client.initialize(&admin, &xlm, &commitment, &0);

        assert_eq!(client.get_pot(), 0);
        assert_eq!(client.get_dig_count(), 0);
        assert_eq!(client.get_commitment(), commitment);

        let state = client.get_game_state();
        assert!(!state.treasure_found);
        assert!(!state.has_winner);
    }

    #[test]
    fn test_dig_and_win() {
        let (env, admin, client) = setup_env();
        let xlm = env.register_stellar_asset_contract_v2(admin.clone()).address();
        let commitment = BytesN::from_array(&env, &[0xAB; 32]);

        client.initialize(&admin, &xlm, &commitment, &0);

        let player = Address::generate(&env);

        // Mint XLM to the player so they can pay dig fees.
        let xlm_client = token::StellarAssetClient::new(&env, &xlm);
        xlm_client.mint(&player, &(5 * DIG_COST_STROOPS));

        // Dig 1: distance = 5
        let proof1 = Bytes::from_slice(&env, &[1u8; 64]);
        let rec = client.dig(&player, &1, &2, &5, &proof1, &commitment);
        assert_eq!(rec.distance, 5);
        assert_eq!(rec.dig_number, 1);
        assert_eq!(client.get_pot(), DIG_COST_STROOPS);

        // Dig 2: distance = 0 -> win!
        let proof2 = Bytes::from_slice(&env, &[2u8; 64]);
        let rec2 = client.dig(&player, &3, &7, &0, &proof2, &commitment);
        assert_eq!(rec2.distance, 0);

        let state = client.get_game_state();
        assert!(state.treasure_found);
        assert!(state.has_winner);
        assert_eq!(state.winner, player);
        assert_eq!(state.pot, 0); // pot paid out
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #3)")]
    fn test_cannot_dig_after_win() {
        let (env, admin, client) = setup_env();
        let xlm = env.register_stellar_asset_contract_v2(admin.clone()).address();
        let commitment = BytesN::from_array(&env, &[0xAB; 32]);

        client.initialize(&admin, &xlm, &commitment, &0);

        let player = Address::generate(&env);
        let xlm_client = token::StellarAssetClient::new(&env, &xlm);
        xlm_client.mint(&player, &(5 * DIG_COST_STROOPS));

        let proof = Bytes::from_slice(&env, &[1u8; 64]);
        client.dig(&player, &3, &7, &0, &proof, &commitment);

        // Second dig should fail with GameOver.
        client.dig(&player, &1, &1, &4, &proof, &commitment);
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #4)")]
    fn test_cannot_dig_same_spot() {
        let (env, admin, client) = setup_env();
        let xlm = env.register_stellar_asset_contract_v2(admin.clone()).address();
        let commitment = BytesN::from_array(&env, &[0xAB; 32]);

        client.initialize(&admin, &xlm, &commitment, &0);

        let player = Address::generate(&env);
        let xlm_client = token::StellarAssetClient::new(&env, &xlm);
        xlm_client.mint(&player, &(5 * DIG_COST_STROOPS));

        let proof = Bytes::from_slice(&env, &[1u8; 64]);
        client.dig(&player, &1, &2, &5, &proof, &commitment);

        // Same (1, 2) spot again should fail with SpotAlreadyDug.
        client.dig(&player, &1, &2, &5, &proof, &commitment);
    }
}
