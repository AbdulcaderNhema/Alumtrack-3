-- AlumTrack schema (MySQL 8+)
-- Create the database first (or run `npm run db:setup`, which does it for you):
--   CREATE DATABASE alumtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--   USE alumtrack;
--   SOURCE database/schema.sql;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('alumni', 'admin') NOT NULL DEFAULT 'alumni',
  -- Admin tier for accounts with role = 'admin'. NULL for alumni accounts.
  admin_role ENUM('head', 'standard', 'viewer') NULL,
  full_name VARCHAR(150) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  -- Soft delete (Head Admin Recycle Bin): 1 = binned, hidden from live UIs.
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role),
  KEY idx_users_admin_role (admin_role),
  KEY idx_users_is_deleted (is_deleted),
  KEY idx_users_deleted_at (deleted_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token_hash),
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- One alumni profile per user account. Registration creates the account, then
-- the profile and its related records below in a single transaction.
CREATE TABLE IF NOT EXISTS alumni_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  middle_name VARCHAR(100) NULL,
  gender ENUM('Male', 'Female') NOT NULL,
  birth_date DATE NOT NULL,
  age TINYINT UNSIGNED NULL,
  ethnicity VARCHAR(120) NOT NULL,
  birth_place VARCHAR(200) NOT NULL,
  religion VARCHAR(120) NOT NULL,
  mobile_number VARCHAR(30) NOT NULL,
  contact_email VARCHAR(255) NOT NULL,
  akan_email VARCHAR(255) NULL,
  facebook VARCHAR(255) NULL,
  course VARCHAR(200) NULL,
  college VARCHAR(200) NULL,
  batch_year SMALLINT UNSIGNED NULL,
  employment_status ENUM('employed', 'unemployed', 'unknown') NOT NULL DEFAULT 'unknown',
  current_position VARCHAR(200) NULL,
  current_company VARCHAR(200) NULL,
  current_region VARCHAR(120) NULL,
  current_city VARCHAR(120) NULL,
  current_country VARCHAR(120) NULL,
  avatar_data MEDIUMTEXT NULL,
  avatar_updated_at DATETIME(3) NULL,
  latitude DECIMAL(10, 7) NULL,
  longitude DECIMAL(10, 7) NULL,
  verification_status ENUM('pending', 'verified', 'rejected') NOT NULL DEFAULT 'pending',
  verified_at DATETIME NULL,
  verified_by BIGINT UNSIGNED NULL,
  id_no VARCHAR(50) NULL,
  submitted_id_no VARCHAR(50) NULL,
  is_claimed TINYINT(1) NOT NULL DEFAULT 1,
  verification_method VARCHAR(50) NULL,
  name_mismatch_flag TINYINT(1) NOT NULL DEFAULT 0,
  supporting_proof_url VARCHAR(1000) NULL,
  supporting_proof_name VARCHAR(255) NULL,
  supporting_proof_type VARCHAR(100) NULL,
  supporting_proof_size BIGINT UNSIGNED NULL,
  supporting_proofs_json LONGTEXT NULL,
  record_source VARCHAR(20) NOT NULL DEFAULT 'alumni_registered',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_profile_updated_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_profiles_user (user_id),
  UNIQUE KEY uq_alumni_id_no (id_no),
  KEY idx_profiles_verification (verification_status),
  KEY idx_profiles_identity_match (id_no, is_claimed),
  KEY idx_profiles_employment (employment_status),
  KEY idx_profiles_batch (batch_year),
  KEY idx_alumni_profiles_is_deleted (is_deleted),
  KEY idx_profiles_record_source (record_source),
  KEY idx_alumni_profiles_deleted_at (deleted_at),
  CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_profiles_verifier FOREIGN KEY (verified_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alumni_notification_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  notification_type VARCHAR(100) NOT NULL,
  trigger_source VARCHAR(50) NOT NULL DEFAULT 'automatic',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_alumni_notification_user_type (user_id, notification_type, created_at),
  KEY idx_alumni_notification_created (created_at),
  CONSTRAINT fk_alumni_notification_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alumni_addresses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('current', 'home') NOT NULL,
  building VARCHAR(120) NULL,
  house_no VARCHAR(50) NULL,
  block VARCHAR(50) NULL,
  street VARCHAR(150) NULL,
  subdivision VARCHAR(150) NULL,
  country VARCHAR(120) NULL,
  city VARCHAR(120) NULL,
  province VARCHAR(120) NULL,
  zip_code VARCHAR(20) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_addresses_user_kind (user_id, kind),
  CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alumni_education (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  level ENUM('Post Graduate Degree', 'Graduate Degree', 'Baccalaureate Degree') NOT NULL,
  school_id_no VARCHAR(50) NULL,
  degree VARCHAR(200) NOT NULL,
  major VARCHAR(200) NULL,
  college VARCHAR(200) NULL,
  school VARCHAR(200) NOT NULL,
  school_address VARCHAR(255) NULL,
  graduated_on DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_education_user (user_id),
  CONSTRAINT fk_education_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alumni_employment (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 1,
  position VARCHAR(200) NULL,
  company VARCHAR(200) NULL,
  company_address VARCHAR(255) NULL,
  length_of_employment VARCHAR(100) NULL,
  years_in_office VARCHAR(50) NULL,
  work_location ENUM('Local', 'Abroad') NULL,
  sector ENUM(
    'Government',
    'Non-Government / Private Institution',
    'Freelance / Entrepreneurial'
  ) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_employment_user (user_id),
  CONSTRAINT fk_employment_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alumni_organizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  address VARCHAR(255) NULL,
  position VARCHAR(200) NULL,
  contact_no VARCHAR(50) NULL,
  email VARCHAR(255) NULL,
  member_since DATE NULL,
  organization_type ENUM('Secular', 'Non-secular') NULL DEFAULT 'Secular',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_organizations_user (user_id),
  CONSTRAINT fk_organizations_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Per-account privacy and notification preferences. A missing row means the
-- defaults below, so existing accounts need no backfill.
CREATE TABLE IF NOT EXISTS alumni_privacy_settings (
  user_id BIGINT UNSIGNED NOT NULL,
  public_show_contact TINYINT(1) NOT NULL DEFAULT 0,
  public_show_email TINYINT(1) NOT NULL DEFAULT 0,
  public_show_employment TINYINT(1) NOT NULL DEFAULT 1,
  public_include_region_stats TINYINT(1) NOT NULL DEFAULT 1,
  gis_show_workplace TINYINT(1) NOT NULL DEFAULT 1,
  gis_nearby_discovery TINYINT(1) NOT NULL DEFAULT 1,
  gis_city_only TINYINT(1) NOT NULL DEFAULT 0,
  directory_show_facebook TINYINT(1) NOT NULL DEFAULT 0,
  directory_show_workplace TINYINT(1) NOT NULL DEFAULT 1,
  directory_show_region TINYINT(1) NOT NULL DEFAULT 1,
  directory_show_mobile TINYINT(1) NOT NULL DEFAULT 0,
  notify_events TINYINT(1) NOT NULL DEFAULT 1,
  notify_jobs TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_privacy_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- Audit trail for actions performed inside the admin console.
CREATE TABLE IF NOT EXISTS activity_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_user_id BIGINT UNSIGNED NULL,
  actor_name VARCHAR(150) NULL,
  action VARCHAR(255) NOT NULL,
  entity_type VARCHAR(50) NULL,
  entity_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_created (created_at),
  CONSTRAINT fk_activity_actor FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- OARCC support chat (idempotently created by chat.server.ts at first API use).
CREATE TABLE IF NOT EXISTS chat_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  alumni_user_id BIGINT UNSIGNED NOT NULL,
  mode ENUM('bot', 'agent', 'agent_active') NOT NULL DEFAULT 'bot',
  status ENUM('open', 'resolved') NOT NULL DEFAULT 'open',
  unread_admin_count INT UNSIGNED NOT NULL DEFAULT 0,
  unread_alumni_count INT UNSIGNED NOT NULL DEFAULT 0,
  last_message_preview VARCHAR(255) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_chat_sessions_alumni (alumni_user_id, status, updated_at),
  KEY idx_chat_sessions_inbox (mode, status, updated_at),
  CONSTRAINT fk_chat_sessions_alumni FOREIGN KEY (alumni_user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id BIGINT UNSIGNED NOT NULL,
  sender_type ENUM('alumni', 'bot', 'admin') NOT NULL,
  sender_name VARCHAR(100) NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  is_edited TINYINT(1) NOT NULL DEFAULT 0,
  edit_history JSON NULL,
  attachments_json JSON NULL,
  is_announcement TINYINT(1) NOT NULL DEFAULT 0,
  broadcast_id VARCHAR(64) NULL,
  broadcast_filter_summary VARCHAR(500) NULL,
  broadcast_filters_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_chat_messages_session (session_id, id),
  KEY idx_chat_messages_unread (session_id, sender_type, is_read),
  KEY idx_chat_messages_broadcast (broadcast_id),
  CONSTRAINT fk_chat_messages_session FOREIGN KEY (session_id)
    REFERENCES chat_sessions (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- History of alumni CSV imports (collapsible list in the import modal).
CREATE TABLE IF NOT EXISTS alumni_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  filename VARCHAR(255) NULL,
  total_rows INT UNSIGNED NOT NULL DEFAULT 0,
  created_rows INT UNSIGNED NOT NULL DEFAULT 0,
  updated_rows INT UNSIGNED NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_imports_created (created_at),
  CONSTRAINT fk_imports_actor FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS posts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  type ENUM('Announcement', 'News / Event', 'Job Offering') NOT NULL,
  title VARCHAR(255) NOT NULL,
  content TEXT NULL,
  excerpt VARCHAR(500) NULL,
  status ENUM('Published', 'Draft') NOT NULL DEFAULT 'Published',
  posted_at DATE NULL,
  company VARCHAR(255) NULL,
  location VARCHAR(255) NULL,
  job_type VARCHAR(100) NULL,
  salary VARCHAR(160) NULL,
  deadline DATE NULL,
  qualifications TEXT NULL,
  apply_link VARCHAR(500) NULL,
  images JSON NULL,
  featured TINYINT(1) NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NULL,
  updated_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_posts_title (title),
  KEY idx_posts_status (status),
  KEY idx_posts_type (type),
  KEY idx_posts_is_deleted (is_deleted),
  KEY idx_posts_deleted_at (deleted_at),
  CONSTRAINT fk_posts_author FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
