import { plainToInstance, Type } from 'class-transformer';
import { IsIn, IsInt, IsString, IsUrl, Matches, Max, Min, validateSync } from 'class-validator';

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65_535)
  API_PORT = 3001;

  @IsIn(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  LOG_LEVEL = 'info';

  @IsString()
  @Matches(/^postgres(?:ql)?:\/\//)
  DATABASE_URL!: string;

  @IsUrl({ require_tld: false })
  COUNTER_WEB_ORIGIN = 'http://localhost:5173';

  @IsUrl({ require_tld: false })
  PUBLIC_WEB_ORIGIN = 'http://localhost:3000';
}

export function validateEnvironment(configuration: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, configuration, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.join(', ')}`);
  }

  return validated;
}
