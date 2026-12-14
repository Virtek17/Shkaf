DO $verify$
BEGIN
INSERT INTO users(id, display_name, updated_at) VALUES
 ('00000000-0000-0000-0000-000000000101','A03 U1',now()),
 ('00000000-0000-0000-0000-000000000102','A03 U2',now());
INSERT INTO auth_identities(id,user_id,provider,subject,updated_at) VALUES
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000101','dev_password','a03one',now()),
 ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000102','dev_password','a03two',now());
INSERT INTO password_credentials(identity_id,password_hash,hash_version) VALUES
 ('00000000-0000-0000-0000-000000000201',repeat('x',64),1),
 ('00000000-0000-0000-0000-000000000202',repeat('x',64),1);
SET CONSTRAINTS ALL IMMEDIATE;
PERFORM pg_temp.a03_reject($q$UPDATE password_credentials SET identity_id='00000000-0000-0000-0000-000000000202' WHERE identity_id='00000000-0000-0000-0000-000000000201'$q$,'23514');
INSERT INTO auth_identities(id,user_id,provider,subject,telegram_phone_normalized,telegram_contact_accepted_at,updated_at)
VALUES ('00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000101','telegram','123456789','+79990000001',now(),now());
INSERT INTO user_role_grants(id,user_id,role,source) VALUES
 ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000101','renter','registration'),
 ('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000101','operator','bootstrap');
INSERT INTO auth_sessions(id,user_id,identity_id,absolute_expires_at,idle_expires_at) VALUES
 ('00000000-0000-0000-0000-000000000401','00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000201',now()+interval '90 days',now()+interval '30 days'),
 ('00000000-0000-0000-0000-000000000402','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000202',now()+interval '90 days',now()+interval '30 days');
PERFORM pg_temp.a03_reject($q$INSERT INTO auth_sessions(id,user_id,identity_id,absolute_expires_at,idle_expires_at) VALUES(gen_random_uuid(),'00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000201',now()+interval '90 days',now()+interval '30 days')$q$,'23503');
PERFORM pg_temp.a03_reject($q$UPDATE auth_identities SET user_id='00000000-0000-0000-0000-000000000102' WHERE subject='a03one'$q$,'23514');
PERFORM pg_temp.a03_reject($q$INSERT INTO auth_identities(id,user_id,provider,subject,updated_at) VALUES(gen_random_uuid(),'00000000-0000-0000-0000-000000000102','dev_password','a03one',now())$q$,'23505');
PERFORM pg_temp.a03_reject($q$INSERT INTO password_credentials(identity_id,password_hash,hash_version) VALUES('00000000-0000-0000-0000-000000000203',repeat('x',64),1)$q$,'23514');
PERFORM pg_temp.a03_reject($q$DELETE FROM password_credentials WHERE identity_id='00000000-0000-0000-0000-000000000201'$q$,'23514');
PERFORM pg_temp.a03_reject($q$INSERT INTO user_role_grants(id,user_id,role,source) VALUES(gen_random_uuid(),'00000000-0000-0000-0000-000000000101','operator','registration')$q$,'23514');
PERFORM pg_temp.a03_reject($q$INSERT INTO user_role_grants(id,user_id,role,source) VALUES(gen_random_uuid(),'00000000-0000-0000-0000-000000000101','renter','registration')$q$,'23505');
PERFORM pg_temp.a03_reject($q$DELETE FROM users WHERE id='00000000-0000-0000-0000-000000000101'$q$,'23001');
INSERT INTO session_tokens(id,session_id,kind,token_hash,expires_at) VALUES
 ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000401','refresh',repeat('a',64),now()+interval '29 days'),
 ('00000000-0000-0000-0000-000000000502','00000000-0000-0000-0000-000000000402','refresh',repeat('b',64),now()+interval '29 days');
PERFORM pg_temp.a03_reject($q$INSERT INTO session_tokens(id,session_id,kind,token_hash,expires_at) VALUES(gen_random_uuid(),'00000000-0000-0000-0000-000000000401','refresh',repeat('c',64),now()+interval '29 days')$q$,'23505');
PERFORM pg_temp.a03_reject($q$INSERT INTO session_tokens(id,session_id,kind,token_hash,expires_at) VALUES(gen_random_uuid(),'00000000-0000-0000-0000-000000000401','access',repeat('c',64),now()+interval '20 minutes')$q$,'23514');
UPDATE session_tokens SET consumed_at=now() WHERE id='00000000-0000-0000-0000-000000000501';
INSERT INTO session_tokens(id,session_id,kind,token_hash,expires_at) VALUES
 ('00000000-0000-0000-0000-000000000503','00000000-0000-0000-0000-000000000401','refresh',repeat('c',64),now()+interval '29 days');
PERFORM pg_temp.a03_reject($q$UPDATE session_tokens SET replaced_by_token_id='00000000-0000-0000-0000-000000000502' WHERE id='00000000-0000-0000-0000-000000000501'$q$,'23514');
UPDATE session_tokens SET replaced_by_token_id='00000000-0000-0000-0000-000000000503' WHERE id='00000000-0000-0000-0000-000000000501';
PERFORM pg_temp.a03_reject($q$UPDATE session_tokens SET consumed_at=NULL WHERE id='00000000-0000-0000-0000-000000000501'$q$,'23514');
PERFORM pg_temp.a03_reject($q$UPDATE auth_sessions SET absolute_expires_at=absolute_expires_at+interval '1 day' WHERE id='00000000-0000-0000-0000-000000000401'$q$,'23514');
PERFORM pg_temp.a03_reject($q$INSERT INTO auth_rate_limit_buckets(id,scope,key_hash,window_started_at,request_count,expires_at) VALUES(gen_random_uuid(),'login',repeat('f',64),now(),-1,now()+interval '10 minutes')$q$,'23514');
PERFORM pg_temp.a03_reject($q$INSERT INTO identity_audit_events(id,action,actor_kind,outcome) VALUES(gen_random_uuid(),'role.grant','user','ok')$q$,'23514');
PERFORM pg_temp.a03_reject($q$INSERT INTO auth_attempts(id,purpose,initiator_challenge,start_payload_hash,expires_at) VALUES(gen_random_uuid(),'link_identity',repeat('d',64),repeat('e',64),now()+interval '5 minutes')$q$,'23514');
END $verify$;
