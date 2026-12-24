import { Module } from '@nestjs/common';
import { AllowanceService } from './allowance.service.js';

/** The monthly email allowance, used by the planner (each campaign email) and lead finding (how many to find). */
@Module({ providers: [AllowanceService], exports: [AllowanceService] })
export class AllowanceModule {}
