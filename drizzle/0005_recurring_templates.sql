ALTER TABLE "work_templates" ADD COLUMN "shares" jsonb;--> statement-breakpoint
ALTER TABLE "work_templates" ADD COLUMN "recurrence" varchar(10) DEFAULT 'WEEKLY' NOT NULL;--> statement-breakpoint
ALTER TABLE "work_templates" ADD COLUMN "anchor_week" date;--> statement-breakpoint
ALTER TABLE "work_templates" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "work_templates" ADD CONSTRAINT "work_templates_recurrence_ck" CHECK ("work_templates"."recurrence" IN ('WEEKLY','BIWEEKLY','MONTHLY') AND ("work_templates"."recurrence" <> 'BIWEEKLY' OR "work_templates"."anchor_week" IS NOT NULL));