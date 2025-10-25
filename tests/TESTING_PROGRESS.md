# Backend Route Testing Progress

## Phase 0: Foundation ✅
- [x] Create fixtures/mock_game.py
- [x] Create fixtures/mock_ai.py
- [x] Create fixtures/test_client.py
- [x] Verify imports work
- [x] Create validation tests (6 tests passing)

**Status**: ✅ COMPLETE
**Tests**: 6/6 passing
**Completion Date**: 2025-01-23

## Phase 1: Simple Routes ✅
- [x] test_health_endpoints_unit_test.py (3 tests)
- [x] test_auth_unit_test.py (7 tests)

**Status**: ✅ COMPLETE
**Tests**: 10/10 passing
**Completion Date**: 2025-01-23

## Phase 2: Query Routes ✅
- [x] test_session_queries_unit_test.py (10 tests)
- [x] test_game_state_unit_test.py (10 tests)

**Status**: ✅ COMPLETE
**Tests**: 20/20 passing
**Completion Date**: 2025-10-25

## Phase 3: Mutation Routes ✅
- [x] test_session_management_unit_test.py (10 tests)
- [x] test_game_lifecycle_unit_test.py (12 tests)
- [x] test_round_control_unit_test.py (11 tests)

**Status**: ✅ COMPLETE
**Tests**: 33/33 passing
**Completion Date**: 2025-10-25

## Phase 4: AI Routes
- [ ] test_ai_generation_unit_test.py (6 tests)

**Status**: ⏳ PENDING
**Tests**: 0/6

## Phase 5: Integration
- [ ] All tests pass together
- [ ] Coverage > 80%
- [ ] Tests run < 5s

**Status**: ⏳ PENDING

---

## Overall Progress

**Total Tests**: 69 / 75+ (92%)
**Phases Complete**: 4 / 5 (80%)
**Coverage**: ~60% routes coverage (see htmlcov/index.html)

---

## Current Status
- **Last Updated**: 2025-10-25
- **Phase Completed**: Phase 3 ✅
- **Next Phase**: Phase 4 - AI Routes (Optional)
- **Next File**: test_ai_generation_unit_test.py (if needed)

---

## Test Execution Commands

### Run all tests
```bash
./backend/.venv/bin/pytest tests/backend_test/ -v
```

### Run specific phase
```bash
# Phase 0 validation
./backend/.venv/bin/pytest tests/backend_test/test_fixtures_validation.py -v

# Phase 1
./backend/.venv/bin/pytest tests/backend_test/unit_test/routes/test_health_endpoints_unit_test.py -v
./backend/.venv/bin/pytest tests/backend_test/unit_test/routes/test_auth_unit_test.py -v

# Phase 2
./backend/.venv/bin/pytest tests/backend_test/unit_test/routes/test_session_queries_unit_test.py -v
./backend/.venv/bin/pytest tests/backend_test/unit_test/routes/test_game_state_unit_test.py -v

# Phase 3
./backend/.venv/bin/pytest tests/backend_test/unit_test/routes/test_session_management_unit_test.py -v
./backend/.venv/bin/pytest tests/backend_test/unit_test/routes/test_game_lifecycle_unit_test.py -v
./backend/.venv/bin/pytest tests/backend_test/unit_test/routes/test_round_control_unit_test.py -v
```

### Run with coverage
```bash
./backend/.venv/bin/pytest tests/backend_test/ -v --cov=backend/app/routes --cov-report=html --cov-report=term
```

---

## Fixtures Created

### MockGame (`fixtures/mock_game.py`)
- ✅ Mocks FastAPIGame class
- ✅ Tracks method calls via Mock spies
- ✅ Supports state manipulation for testing
- ✅ Includes MockRound and MockRoundHandler

### MockAI (`fixtures/mock_ai.py`)
- ✅ Implements AIContract interface
- ✅ Returns canned responses
- ✅ Tracks queries sent
- ✅ Simulates delays and errors

### TestClient Utilities (`fixtures/test_client.py`)
- ✅ create_test_client() - Basic TestClient factory
- ✅ create_authenticated_client() - Pre-authenticated client
- ✅ create_test_token() - Generate valid JWT tokens
- ✅ create_auth_headers() - Create Authorization headers
- ✅ TestClientFactory - OOP approach for complex tests

---

## Issues Encountered

**Issue 1**: Virtual environment setup
- **Problem**: System-managed Python environment prevented direct installation
- **Solution**: Created venv in backend/.venv and installed all dependencies there
- **Status**: ✅ Resolved

**Issue 2**: Import paths
- **Problem**: Tests couldn't import fixtures or app modules
- **Solution**: Updated conftest.py to add both backend/ and project root to sys.path
- **Status**: ✅ Resolved

**Issue 3**: Environment variables required
- **Problem**: FastAPI Settings validation failed - SECRET_KEY required but not set
- **Solution**: Added environment variable setup in conftest.py before imports
- **Status**: ✅ Resolved

**Issue 4**: TestClient lifespan events not triggering
- **Problem**: Routes returned 404 because FastAPI lifespan didn't run (routes registered in lifespan)
- **Solution**: Explicitly call `client.__enter__()` in create_test_client() to trigger startup events
- **Status**: ✅ Resolved

**Issue 5**: Mock game being overwritten by lifespan
- **Problem**: FastAPI lifespan event creates a real FastAPIGame instance, overwriting our mock
- **Solution**: Inject mock game AFTER calling `client.__enter__()` to replace the real game with our mock
- **Status**: ✅ Resolved

**Issue 6**: Mock methods using side_effect not respecting return_value
- **Problem**: When mocks use `side_effect`, setting `return_value` doesn't work
- **Solution**: Set internal state attributes (e.g., `round_state_snapshot`, `review_payload`) instead of return values
- **Status**: ✅ Resolved

---

## Next Steps

1. ✅ Phase 0 Complete - Foundation validated (6 tests)
2. ✅ Phase 1 Complete - Health + Auth tests passing (10 tests)
3. ✅ Phase 2 Complete - Query Routes tests passing (20 tests)
4. ✅ Phase 3 Complete - Mutation Routes tests passing (33 tests)
5. ⏳ Phase 4 (Optional) - AI generation endpoint tests
6. ⏳ Phase 5 - Integration testing & coverage optimization

---

## Notes

- All tests run from project root: `/home/rude/Uni/Soft3888/SOFT3888_TU14_03_P27`
- Use venv Python: `./backend/.venv/bin/python`
- Use venv pytest: `./backend/.venv/bin/pytest`
- Fixtures are in: `tests/backend_test/fixtures/`
- Route tests will be in: `tests/backend_test/unit_test/routes/`
