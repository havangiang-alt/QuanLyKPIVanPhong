#!/bin/sh
# Chạy một lần khi khởi tạo volume PostgreSQL: tạo 3 CSDL tách biệt và 2 vai trò ít quyền.
set -e
psql -v ON_ERROR_STOP=1 -v owner_pw="$KPI_OWNER_PASSWORD" -v app_pw="$KPI_APP_PASSWORD" --username postgres <<'SQL'
CREATE ROLE kpi_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE kpi_app LOGIN PASSWORD :'app_pw';
CREATE DATABASE kpi_official OWNER kpi_owner;
CREATE DATABASE kpi_demo OWNER kpi_owner;
CREATE DATABASE kpi_test OWNER kpi_owner;
REVOKE CONNECT ON DATABASE kpi_official, kpi_demo, kpi_test FROM PUBLIC;
GRANT CONNECT ON DATABASE kpi_official, kpi_demo, kpi_test TO kpi_app;
SQL
