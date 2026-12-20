alter table ppay_panel.profiles
 drop constraint profiles_employee_code_check,
 add constraint profiles_employee_code_check check (employee_code ~ '^U[0-9]{5,99}$');
