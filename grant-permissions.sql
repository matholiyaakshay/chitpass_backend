-- ═══════════════════════════════════════════════════════════════
-- Grant Permissions to chit_user for All Tables
-- ═══════════════════════════════════════════════════════════════

-- Grant permissions on existing tables
GRANT ALL PRIVILEGES ON TABLE users TO chit_user;
GRANT ALL PRIVILEGES ON TABLE game_history TO chit_user;

-- Grant permissions on ad rewards tables
GRANT ALL PRIVILEGES ON TABLE user_ad_watches TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE user_ad_watches_id_seq TO chit_user;

-- Grant permissions on quests & battle pass tables (if they exist)
GRANT ALL PRIVILEGES ON TABLE daily_quests TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE daily_quests_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE battle_pass TO chit_user;

GRANT ALL PRIVILEGES ON TABLE battle_pass_rewards TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE battle_pass_rewards_id_seq TO chit_user;

-- Grant permissions on social features tables
GRANT ALL PRIVILEGES ON TABLE clans TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE clans_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE clan_members TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE clan_members_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE referrals TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE referrals_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE clan_invitations TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE clan_invitations_id_seq TO chit_user;

-- Grant permissions on tournament tables
GRANT ALL PRIVILEGES ON TABLE tournaments TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE tournaments_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE tournament_participants TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE tournament_participants_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE tournament_matches TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE tournament_matches_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE spectators TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE spectators_id_seq TO chit_user;

GRANT ALL PRIVILEGES ON TABLE game_events TO chit_user;
GRANT USAGE, SELECT ON SEQUENCE game_events_id_seq TO chit_user;

-- Grant permissions on views
GRANT SELECT ON user_daily_ad_stats TO chit_user;
GRANT SELECT ON user_daily_quests_today TO chit_user;
GRANT SELECT ON clan_leaderboard TO chit_user;
GRANT SELECT ON user_clan_info TO chit_user;
GRANT SELECT ON referral_stats TO chit_user;
GRANT SELECT ON active_tournaments TO chit_user;
GRANT SELECT ON tournament_leaderboard TO chit_user;

-- Grant default privileges for future tables
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO chit_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO chit_user;

-- Verify permissions
\dp users
\dp user_ad_watches
