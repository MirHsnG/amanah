| Requirement | Backend tests (pytest) | Frontend tests (Vitest) |
| --- | --- | --- |
| INV-01 | test_files.py::test_upload_stores_only_ciphertext | keys.test.ts: unlocked private keys are non-extractable |
| INV-02 | test_files.py::test_upload_stores_only_ciphertext; test_formats.py::test_file_and_wrap; test_restricted.py::test_rotation_replaces_keys_atomically | basics.test.ts: round trip, fresh IV, and failures on wrong key/AAD/tamper; keys.test.ts: encryptFile round trip and fresh IV each call; keys.test.ts: swapping version id in AAD fails; review.test.ts: decrypt rejects a non-12-byte IV and a tampered tag |
| INV-03 | test_access.py::test_access_matrix; test_access.py::test_old_epoch_share_denied; test_access.py::test_restricted_rules; test_restricted.py::test_rotation_replaces_keys_atomically; test_sharing.py::test_share_download_limit_and_expiry | – |
| INV-05 | test_access.py::test_access_matrix; test_admin.py::test_non_admin_gets_404 | – |
| INV-06 | test_files.py::test_upload_with_bad_signature_rejected; test_review_fixes.py::test_integrity_report_after_last_download | files.test.ts: tampered ciphertext blocked; keys.test.ts: sign/verify, tamper and wrong key fail; restricted.test.ts: a tampered grant download is blocked and reported; restricted.test.ts: a version with a bad signature is not re-signed; sharing.test.ts: tampered quick share ciphertext is blocked |
| INV-07 | test_auth.py::test_register_requires_totp_then_activates; test_formats.py::test_password_and_recovery_derivation | basics.test.ts: KEK is non-extractable and independent of the auth key |
| INV-08 | test_account.py::test_totp_reset_switches_secret; test_auth.py::test_login_two_steps; test_auth.py::test_register_requires_totp_then_activates; test_auth.py::test_totp_replay_rejected | – |
| INV-09 | test_audit.py::test_attacker_without_key_cannot_rebuild; test_audit.py::test_chain_appends_and_verifies; test_audit.py::test_verify_detects_deletion; test_audit.py::test_verify_detects_edit; test_audit.py::test_verify_detects_reorder_and_tail_rewrite; test_review_fixes.py::test_no_lock_inversion_between_sqlite_and_audit | – |
| INV-10 | test_access.py::test_access_matrix; test_access.py::test_admin_gets_404_on_every_content_endpoint; test_admin.py::test_admin_sees_metadata_only; test_lab.py::test_lab_hidden_without_demo_mode | attacks.test.ts: admin overreach blocked on 404 |
| INV-11 | test_access.py::test_unknown_file_and_anonymous_denied; test_account.py::test_cannot_revoke_someone_elses_session; test_auth.py::test_logout_revokes_session_and_replay_fails; test_sharing.py::test_link_failures_identical; test_skeleton.py::test_unknown_api_route_is_generic_404 | files-lab.test.ts: unknown types are refused (fail closed) |
| INV-12 | test_auth.py::test_generic_errors_and_fake_salt | – |
| INV-13 | – | attacks.test.ts: SQL injection not blocked on server error |
| INV-14 | test_restricted.py::test_two_of_three_approval_flow | attacks.test.ts: stored XSS not blocked if an element was injected; components.test.tsx: Table renders untrusted name as text |
| INV-15 | test_lab.py::test_seed_and_lab | – |
| FR-ADM-01 | test_admin.py::test_admin_dashboard_and_audit | – |
| FR-ADM-02 | test_admin.py::test_admin_delete_user_shreds; test_admin.py::test_non_admin_gets_404; test_admin.py::test_user_management | – |
| FR-ADM-03 | test_admin.py::test_admin_dashboard_and_audit | – |
| FR-ADM-04 | test_admin.py::test_canary_alerts_on_access; test_review_fixes.py::test_canary_probe_by_outsider_is_recorded | – |
| FR-ADM-05 | test_access.py::test_admin_gets_404_on_every_content_endpoint; test_admin.py::test_admin_sees_metadata_only | – |
| FR-APR-01 | test_restricted.py::test_python_shamir_twin; test_restricted.py::test_restricted_needs_three_approvers_and_blocks_links | links-shamir.test.ts: GF(2^8) identities; links-shamir.test.ts: any 2 of 3 and all 3 reconstruct; links-shamir.test.ts: round trip over 1000 random keys with share encoding; share-wrap.test.ts: wrapShare/unwrapShare round trip and length checks |
| FR-APR-02 | test_access.py::test_link_rules; test_access.py::test_restricted_rules; test_restricted.py::test_restricted_needs_three_approvers_and_blocks_links; test_restricted.py::test_restricting_shared_file_requires_rotation; test_restricted.py::test_rotation_then_restrict | links-shamir.test.ts: one share reveals nothing (coefficient -> secret is a bijection) |
| FR-APR-03 | test_restricted.py::test_two_of_three_approval_flow | – |
| FR-APR-04 | test_restricted.py::test_two_of_three_approval_flow | restricted.test.ts: a new requester key needs; restricted.test.ts: changed requester key blocks approval |
| FR-APR-05 | test_restricted.py::test_two_of_three_approval_flow | restricted.test.ts: a tampered grant download is blocked and reported; restricted.test.ts: grant shares combine to the file key |
| FR-APR-06 | test_restricted.py::test_two_denials_close | – |
| FR-AUD-01 | test_audit.py::test_full_flow_audit_has_no_secrets | – |
| FR-AUD-03 | test_audit.py::test_chain_appends_and_verifies | attacks.test.ts: audit tampering detected at the changed seq |
| FR-AUD-04 | test_admin.py::test_admin_dashboard_and_audit; test_audit.py::test_verify_detects_edit | – |
| FR-AUD-05 | test_account.py::test_activity_own_only_and_csv | – |
| FR-AUD-06 | test_audit.py::test_details_never_hold_secrets; test_audit.py::test_full_flow_audit_has_no_secrets; test_audit.py::test_long_strings_truncated_and_unknown_event_refused | – |
| FR-AUTH-01 | test_auth.py::test_register_rejects_duplicate_and_bad_input; test_auth.py::test_register_requires_totp_then_activates; test_formats.py::test_password_and_recovery_derivation | basics.test.ts: NFKC normalisation; basics.test.ts: deterministic and matches an independent PBKDF2+HKDF; review.test.ts: browser refuses weak KDF parameters from the server; vectors.test.ts: password derivation matches the Python twin |
| FR-AUTH-02 | test_auth.py::test_register_requires_totp_then_activates | – |
| FR-AUTH-03 | test_auth.py::test_register_requires_totp_then_activates | – |
| FR-AUTH-04 | test_account.py::test_backup_codes_regenerate_invalidates_old; test_auth.py::test_backup_code_single_use; test_auth.py::test_register_requires_totp_then_activates | – |
| FR-AUTH-05 | test_auth.py::test_login_two_steps | – |
| FR-AUTH-06 | test_auth.py::test_lockout_after_five_failures; test_auth.py::test_rate_limit_per_ip; test_auth.py::test_wrong_totp_codes_count_toward_lockout; test_review_fixes.py::test_locked_account_gets_no_more_code_guesses | – |
| FR-AUTH-07 | test_auth.py::test_generic_errors_and_fake_salt | – |
| FR-AUTH-08 | test_auth.py::test_idle_and_absolute_expiry | attacks.test.ts: session replay blocked on 401 without cookie |
| FR-AUTH-09 | test_account.py::test_password_change_rotates_session; test_account.py::test_sessions_list_and_revoke; test_auth.py::test_logout_revokes_session_and_replay_fails | – |
| FR-AUTH-10 | test_auth.py::test_recovery_resets_password_and_ends_sessions | basics.test.ts: recovery derivation matches independent HKDF; vectors.test.ts: recovery derivation and formatting match |
| FR-AUTH-11 | test_account.py::test_not_me_forces_password_change_and_score; test_auth.py::test_new_device_alert | – |
| FR-FILE-01 | test_files.py::test_size_cap_and_quota; test_files.py::test_upload_stores_only_ciphertext; test_files.py::test_upload_validation | – |
| FR-FILE-02 | test_files.py::test_upload_stores_only_ciphertext; test_files.py::test_upload_with_bad_signature_rejected; test_formats.py::test_manifest_signature_fingerprint | files.test.ts: rename manifest matches upload manifest; keys.test.ts: manifest has the exact SDS 5.6 bytes; vectors.test.ts: manifest bytes and a Python signature verify |
| FR-FILE-03 | – | attacks.test.ts: malicious upload blocked by detectType; errors are never; files-lab.test.ts: archives are accepted with a warning; files-lab.test.ts: blocked extension and ELF; files-lab.test.ts: dangerous types are refused even when renamed; files-lab.test.ts: every allowed type is accepted with a valid signature; files-lab.test.ts: every allowed type is refused with a mismatched signature; files-lab.test.ts: exe renamed .pdf is blocked; files-lab.test.ts: unknown types are refused (fail closed); files.test.ts: blocked file types are refused before encryption; review.test.ts: trailing dots/spaces and script types are blocked |
| FR-FILE-04 | – | files-lab.test.ts: blankPdfInfo keeps length and removes the reference; files-lab.test.ts: jpegHasExif finds APP1 Exif; files-lab.test.ts: stripMetadata fails soft without a canvas; review.test.ts: PDF Info dictionary contents are removed, length kept |
| FR-FILE-06 | test_files.py::test_folders_and_move; test_files.py::test_rename_resigned | – |
| FR-FILE-07 | test_files.py::test_owner_download_roundtrip | files.test.ts: a deleted signer blocks the download without an integrity report |
| FR-FILE-08 | – | files-lab.test.ts: real PDF ok, png named .jpg mismatches, text ok |
| FR-FILE-09 | test_files.py::test_versions_and_details; test_review_fixes.py::test_stale_epoch_version_refused | – |
| FR-FILE-10 | test_access.py::test_trash_only_owner_restore; test_files.py::test_trash_restore_permanent | – |
| FR-FILE-11 | test_files.py::test_versions_and_details | – |
| FR-FLD-01 | – | keys.test.ts: folder names round trip and bind to folder id |
| FR-KEY-01 | – | keys.test.ts: private keys round trip under the KEK |
| FR-KEY-03 | – | basics.test.ts: crockford round trip and lenient decode; basics.test.ts: recovery key format and parse |
| FR-KEY-04 | test_account.py::test_password_change_rotates_session | – |
| FR-KEY-05 | test_formats.py::test_manifest_signature_fingerprint | files.test.ts: a changed signer key blocks the download; files.test.ts: pin on first use, flag change; keys.test.ts: fingerprint is 10 groups of 4 uppercase hex; vectors.test.ts: fingerprint matches |
| FR-KEY-07 | test_account.py::test_recovery_key_regenerate_invalidates_old | – |
| FR-LAB-01 | test_lab.py::test_lab_hidden_without_demo_mode; test_lab.py::test_seed_and_lab | attacks.test.ts: brute-force card reports blocked when lockout/429 seen; attacks.test.ts: link guessing card blocked when all 404/429 |
| FR-LAB-02 | – | files-lab.test.ts: ECB leaks identical blocks; files-lab.test.ts: caesar round trip and break; files-lab.test.ts: vigenere round trip and break recovers LEMON; modes.test.ts: ECB leaks equal blocks, GCM does not; modes.test.ts: bitDiff counts differing bits |
| FR-LNK-01 | test_access.py::test_link_rules; test_restricted.py::test_restricted_needs_three_approvers_and_blocks_links; test_sharing.py::test_link_open_and_download_as_visitor; test_sharing.py::test_one_time_password_and_expiry | links-shamir.test.ts: link without password round trip; links-shamir.test.ts: parseFragment rejects malformed input |
| FR-LNK-02 | test_formats.py::test_link_and_quick_tokens; test_sharing.py::test_link_open_and_download_as_visitor | sharing.test.ts: link URL keeps the secret only in the fragment; vectors.test.ts: link and quick-share tokens match |
| FR-LNK-03 | test_sharing.py::test_link_open_and_download_as_visitor | attacks.test.ts: one-time link replay blocked on 200 then 404, and cleans up; links-shamir.test.ts: password link; wrong password gives other token and unwrap fails |
| FR-LNK-04 | test_sharing.py::test_list_extend_revoke_links | – |
| FR-LNK-05 | test_sharing.py::test_link_failures_identical; test_sharing.py::test_link_guessing_rate_limited | – |
| FR-LNK-06 | test_formats.py::test_link_and_quick_tokens; test_sharing.py::test_quick_share | links-shamir.test.ts: quick access token deterministic; sharing.test.ts: quick share round trip |
| FR-PRV-01 | test_privacy.py::test_export | zip.test.ts: archive names are sanitised and unique; zip.test.ts: zip writer produces a valid archive |
| FR-PRV-02 | test_admin.py::test_admin_delete_user_shreds; test_privacy.py::test_crypto_shred; test_review_fixes.py::test_shredded_keys_leave_no_residue_in_db_file | – |
| FR-PRV-05 | test_sharing.py::test_cleanup_purges_quick_and_trash | – |
| FR-SEC-01 | test_account.py::test_alerts_ack_and_settings; test_account.py::test_not_me_forces_password_change_and_score | – |
| FR-SEC-02 | test_account.py::test_sessions_list_and_revoke | – |
| FR-SEC-03 | test_account.py::test_password_change_needs_current_password_and_code; test_account.py::test_password_change_rotates_session | – |
| FR-SEC-04 | test_account.py::test_backup_codes_regenerate_invalidates_old; test_account.py::test_totp_reset_switches_secret | – |
| FR-SEC-05 | test_account.py::test_not_me_forces_password_change_and_score | – |
| FR-SHR-01 | test_sharing.py::test_share_and_recipient_decrypts | – |
| FR-SHR-02 | test_formats.py::test_file_and_wrap; test_sharing.py::test_share_and_recipient_decrypts; test_sharing.py::test_share_validation | keys.test.ts: wrap/unwrap round trip, 384 bytes, wrong key fails; sharing.test.ts: a new recipient needs explicit verification and is pinned on share; vectors.test.ts: Python-wrapped key unwraps and the file decrypts |
| FR-SHR-03 | test_account.py::test_user_lookup | sharing.test.ts: changed fingerprint blocks sharing |
| FR-SHR-04 | test_sharing.py::test_share_download_limit_and_expiry | – |
| FR-SHR-05 | test_access.py::test_reshare_flag_grants_share_only; test_sharing.py::test_reshare_only_when_allowed | – |
| FR-SHR-06 | test_sharing.py::test_recipient_can_remove_from_own_list; test_sharing.py::test_revoke_and_role_change | – |
| FR-SHR-07 | test_restricted.py::test_rotation_replaces_keys_atomically; test_restricted.py::test_rotation_then_restrict; test_review_fixes.py::test_stale_epoch_version_refused; test_sharing.py::test_revoke_and_role_change | restricted.test.ts: a changed approver key aborts the rotation; restricted.test.ts: a version with a bad signature is not re-signed; restricted.test.ts: rotation payload includes every version and the owner key |
| FR-SHR-08 | test_sharing.py::test_share_and_recipient_decrypts | – |
| NFR-PORT-01 | test_skeleton.py::test_init_env_writes_valid_secrets | – |
| NFR-SEC-01 | – | basics.test.ts: b64u round trip without padding; basics.test.ts: utf8, concat, sha256, hex |
| NFR-SEC-02 | test_skeleton.py::test_health_has_security_headers; test_skeleton.py::test_hsts_when_https | – |
| NFR-SEC-03 | test_auth.py::test_csrf_required_and_cookie_flags | – |
| NFR-SEC-04 | test_skeleton.py::test_refuses_bad_totp_key_and_equal_keys; test_skeleton.py::test_refuses_missing_secret; test_skeleton.py::test_refuses_short_secret | – |
| NFR-USE-01 | – | components.test.tsx: ClassificationBadge renders label; components.test.tsx: VerifiedBadge renders state |
| AC-01 | test_files.py::test_upload_stores_only_ciphertext | – |
| AC-02 | test_sharing.py::test_share_and_recipient_decrypts | – |
| AC-04 | test_audit.py::test_verify_detects_edit | – |
| AC-05 | test_auth.py::test_lockout_after_five_failures | – |
| AC-07 | test_access.py::test_access_matrix; test_access.py::test_admin_gets_404_on_every_content_endpoint | – |
| AC-08 | test_sharing.py::test_one_time_password_and_expiry; test_sharing.py::test_revoke_and_role_change | – |
| AC-09 | test_privacy.py::test_crypto_shred; test_review_fixes.py::test_shredded_keys_leave_no_residue_in_db_file | – |
| AC-10 | test_lab.py::test_seed_and_lab | – |
| UC-05 | test_files.py::test_owner_download_roundtrip | – |
| UC-09 | test_sharing.py::test_link_open_and_download_as_visitor | – |
| UC-10 | test_sharing.py::test_quick_share | – |
| UC-11 | test_restricted.py::test_two_of_three_approval_flow | – |
| UC-13 | test_privacy.py::test_crypto_shred | – |
| T-FMT | test_formats.py::test_file_and_wrap; test_formats.py::test_link_and_quick_tokens; test_formats.py::test_manifest_signature_fingerprint; test_formats.py::test_password_and_recovery_derivation; test_lab.py::test_seed_and_lab | – |
| T-PRV | test_privacy.py::test_crypto_shred | – |
| D-11 | test_audit.py::test_attacker_without_key_cannot_rebuild | – |
| D-14 | – | files.test.ts: pin on first use, flag change; restricted.test.ts: a changed approver key aborts the rotation |
| D-19 | test_review_fixes.py::test_no_lock_inversion_between_sqlite_and_audit | – |

*Table 11.3: Requirement-to-test traceability, generated from test markers.*
