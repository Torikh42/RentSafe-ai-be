CREATE TABLE "dispute_evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"dispute_id" text NOT NULL,
	"submitted_by" text NOT NULL,
	"round" integer NOT NULL,
	"evidence_type" text NOT NULL,
	"url" text NOT NULL,
	"description" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dispute_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"dispute_id" text NOT NULL,
	"user_id" text NOT NULL,
	"round" integer NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dispute_verdicts" (
	"id" text PRIMARY KEY NOT NULL,
	"dispute_id" text NOT NULL,
	"round" integer NOT NULL,
	"issued_by" text NOT NULL,
	"issued_by_user_id" text,
	"deduction_amount" integer NOT NULL,
	"refund_amount" integer NOT NULL,
	"reasoning" text NOT NULL,
	"confidence_score" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "disputes" (
	"id" text PRIMARY KEY NOT NULL,
	"contract_id" text NOT NULL,
	"escrow_id" text NOT NULL,
	"inspection_id" text,
	"initiated_by" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"mediation_round" integer DEFAULT 0 NOT NULL,
	"accepted_by_tenant" boolean DEFAULT false NOT NULL,
	"accepted_by_landlord" boolean DEFAULT false NOT NULL,
	"escalated_at" timestamp,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "settlement_status" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "proposed_deduction_amount" integer;--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "proposed_refund_amount" integer;--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "proposed_reason" text;--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "proposed_inspection_id" text;--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "proposed_at" timestamp;--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "settled_deduction_amount" integer;--> statement-breakpoint
ALTER TABLE "escrows" ADD COLUMN "settled_refund_amount" integer;--> statement-breakpoint
ALTER TABLE "inspections" ADD COLUMN "contract_id" text;--> statement-breakpoint
ALTER TABLE "dispute_evidence" ADD CONSTRAINT "dispute_evidence_dispute_id_disputes_id_fk" FOREIGN KEY ("dispute_id") REFERENCES "public"."disputes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute_evidence" ADD CONSTRAINT "dispute_evidence_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute_messages" ADD CONSTRAINT "dispute_messages_dispute_id_disputes_id_fk" FOREIGN KEY ("dispute_id") REFERENCES "public"."disputes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute_messages" ADD CONSTRAINT "dispute_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute_verdicts" ADD CONSTRAINT "dispute_verdicts_dispute_id_disputes_id_fk" FOREIGN KEY ("dispute_id") REFERENCES "public"."disputes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute_verdicts" ADD CONSTRAINT "dispute_verdicts_issued_by_user_id_users_id_fk" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_escrow_id_escrows_id_fk" FOREIGN KEY ("escrow_id") REFERENCES "public"."escrows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_inspection_id_inspections_id_fk" FOREIGN KEY ("inspection_id") REFERENCES "public"."inspections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_initiated_by_users_id_fk" FOREIGN KEY ("initiated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dispute_evidence_dispute_id_idx" ON "dispute_evidence" USING btree ("dispute_id");--> statement-breakpoint
CREATE INDEX "dispute_messages_dispute_id_idx" ON "dispute_messages" USING btree ("dispute_id");--> statement-breakpoint
CREATE INDEX "dispute_verdicts_dispute_id_idx" ON "dispute_verdicts" USING btree ("dispute_id");--> statement-breakpoint
CREATE INDEX "disputes_contract_id_idx" ON "disputes" USING btree ("contract_id");--> statement-breakpoint
CREATE INDEX "disputes_escrow_id_idx" ON "disputes" USING btree ("escrow_id");--> statement-breakpoint
CREATE INDEX "disputes_status_idx" ON "disputes" USING btree ("status");--> statement-breakpoint
ALTER TABLE "escrows" ADD CONSTRAINT "escrows_proposed_inspection_id_inspections_id_fk" FOREIGN KEY ("proposed_inspection_id") REFERENCES "public"."inspections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inspections_contract_id_idx" ON "inspections" USING btree ("contract_id");