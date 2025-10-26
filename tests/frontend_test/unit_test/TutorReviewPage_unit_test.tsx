import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { jest } from '@jest/globals'
import { MemoryRouter } from 'react-router-dom'
import TutorReviewPage from '@/components/TutorReviewPage'

declare global {
  namespace NodeJS {
    interface Global {
      fetch: jest.Mock;
    }
  }
}

type FetchMockSignature = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...(jest.requireActual('react-router-dom') as object),
  useNavigate: () => mockNavigate, 
}));

const mockFetch = jest.fn() as jest.Mock<
  (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
>;

global.fetch = mockFetch; 

global.alert = jest.fn();

jest.useFakeTimers();

const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});


const setupSuccessfulLoad = (responses = mockResponses) => {
    mockFetch.mockImplementation((urlInput) => {
        const url = getUrlString(urlInput); 

        if (url.includes('/api/tutor/game/review')) {
            return Promise.resolve({
                ok: true,
                json: async () => ({ responses }),
            }) as Promise<Response>
        }
        if (url.includes('/api/tutor/game/state')) {
            return Promise.resolve({
                ok: true,
                json: async () => ({ active: true, phase: 'RESULTS', questionMeta: { index: 0 } }),
            }) as Promise<Response>
        }
        return Promise.reject(new Error(`Unhandled fetch for URL: ${url}`));
    });
};


const mockResponses = [
  {
    name: 'Player One',
    body: 'This was my first move.',
    ai_grading: {
      'SESSION LOG': 'Log data...',
      "THE PLAYER'S MOVE": 'Move data...',
      'AI NARRATOR': 'Narrator voice...',
      'OUTCOME': 'Success',
      'SCORE': 90,
      'MISSION DEBRIEFING': {
        'Overall Analysis': 'Good job.',
        'Rubric Breakdown': ['Point 1', 'Point 2'],
      },
      'SURVIVAL TIP': 'Do this.',
    },
  },
  { name: 'Player Two', body: 'This was my second move.' },
];


const getUrlString = (urlInput: string | URL | Request) => {
  if (typeof urlInput === 'string') {
    return urlInput;
  }
  if (urlInput instanceof URL) {
    return urlInput.toString();
  }
  return (urlInput as Request).url.toString();
};

beforeEach(() => {
    mockFetch.mockReset(); 
    mockNavigate.mockClear();
    (global.alert as jest.Mock).mockClear();
    consoleErrorSpy.mockClear();
})
afterAll(() => {
    jest.useRealTimers()
    mockFetch.mockRestore()
    consoleErrorSpy.mockRestore();
})


describe('TutorReviewPage: Core Functionality', () => {

    it('should fetch responses and display the first one on successful load', async () => {
        setupSuccessfulLoad()

        render(
            <MemoryRouter>
                <TutorReviewPage />
            </MemoryRouter>
        )
        
        expect(screen.getByText('Loading responses...')).toBeInTheDocument()

        await waitFor(() => {
            expect(screen.getByText('Player One')).toBeInTheDocument()
        })

        expect(screen.getByText('This was my first move.')).toBeInTheDocument()
        expect(screen.getByText('90')).toBeInTheDocument() 
        expect(screen.getByText('1 / 2')).toBeInTheDocument() 
        expect(screen.getByText('Q1')).toBeInTheDocument() 
    })


    it('should navigate away if the game phase changes', async () => {
  setupSuccessfulLoad(); 
  render(<MemoryRouter><TutorReviewPage /></MemoryRouter>);
  await waitFor(() => expect(screen.getByText('Player One')).toBeInTheDocument());

  mockFetch.mockImplementationOnce((urlInput) => {
    return Promise.resolve({
      ok: true,
      json: async () => ({ active: true, phase: 'ANSWERING' }), 
    }) as Promise<Response>;
  });

  act(() => {
    jest.advanceTimersByTime(2000);
  });

  await waitFor(() => {
    expect(mockNavigate).toHaveBeenCalledWith('/tutor/question', { replace: true });
  });
});


it('should poll for game state periodically', async () => {
  setupSuccessfulLoad(); 
  render(
    <MemoryRouter>
      <TutorReviewPage />
    </MemoryRouter>
  );

  await waitFor(() => {
    expect(screen.getByText('Player One')).toBeInTheDocument();
  });

  mockFetch.mockClear(); 
   mockFetch.mockImplementation((urlInput) => {
     const url = getUrlString(urlInput);
     if (url.includes('/api/tutor/game/state')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ active: true, phase: 'RESULTS' }), 
        }) as Promise<Response>
      }
      return Promise.reject(new Error(`Polling fetch unhandled: ${url}`));
   });



  act(() => {
    jest.advanceTimersByTime(2000); 
  });

  await waitFor(() => {
    const stateCalls = mockFetch.mock.calls.filter(call => 
      getUrlString(call[0]).includes('/api/tutor/game/state')
    );
    expect(stateCalls.length).toBe(1);
  });
});


it('should navigate away if the game phase changes to WAITING_FOR_TUTOR', async () => {
  mockFetch.mockImplementation((urlInput) => {
    const url = getUrlString(urlInput);

    if (url.includes('/api/tutor/game/review')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ responses: mockResponses }),
      } as Response);
    }
    if (url.includes('/api/tutor/game/state')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ active: true, phase: 'WAITING_FOR_TUTOR' }),
      } as Response);
    }
    return Promise.reject(new Error(`Unhandled fetch for URL: ${url}`));
  });


  render(
    <MemoryRouter>
      <TutorReviewPage />
    </MemoryRouter>
  );


  await waitFor(() => {
    expect(screen.getByText('Player One')).toBeInTheDocument();
  });

  act(() => {
    jest.advanceTimersByTime(2000);
  });

  await waitFor(() => {
    expect(mockNavigate).toHaveBeenCalledWith('/tutor/dashboard', { replace: true });
  });
});

    it('should disable the "Previous" button when on the first response', async () => {
    setupSuccessfulLoad(); 

    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );

    await waitFor(() => {
        expect(screen.getByText('Player One')).toBeInTheDocument();
    });

    const previousButton = screen.getByText('← Previous');
    const nextButton = screen.getByText('Next →');

    expect(previousButton).toBeDisabled(); 
    expect(nextButton).toBeEnabled();     
});

    it('should disable the "Next" button when on the last response', async () => {
    setupSuccessfulLoad(); 
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );

    await waitFor(() => {
        expect(screen.getByText('Player One')).toBeInTheDocument();
    });


    const nextButton = screen.getByText('Next →');
    await user.click(nextButton);

    await waitFor(() => {
        expect(screen.getByText('Player Two')).toBeInTheDocument();
    });


    const previousButton = screen.getByText('← Previous');

    expect(previousButton).toBeEnabled(); 
    expect(nextButton).toBeDisabled();    
});

    it('should enable both "Previous" and "Next" buttons when on a middle response', async () => {
    const threeResponses = [
        ...mockResponses,
        { name: 'Player Three', body: 'My third move.' }
    ];
    setupSuccessfulLoad(threeResponses);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );

    await waitFor(() => {
        expect(screen.getByText('Player One')).toBeInTheDocument();
    });

    const nextButton = screen.getByText('Next →');
    await user.click(nextButton);

    await waitFor(() => {
        expect(screen.getByText('Player Two')).toBeInTheDocument();
    });


    const previousButton = screen.getByText('← Previous');

    expect(previousButton).toBeEnabled(); 
    expect(nextButton).toBeEnabled();     
});

    it('should show the override panel and pre-fill score when starting override', async () => {
    setupSuccessfulLoad(); 
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );

    await waitFor(() => {
        expect(screen.getByText('Player One')).toBeInTheDocument();
    });

    const overrideButton = screen.getByText('Override Score');
    await user.click(overrideButton);

    await waitFor(() => {
        expect(screen.getByText('✏️ Manual Score Override')).toBeInTheDocument();
    });

    const scoreInput = screen.getByPlaceholderText('Enter score (0-100)');
    expect(scoreInput).toHaveValue(90);
});

    it('should hide the override panel when cancelling override', async () => {

    setupSuccessfulLoad();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );

    await waitFor(() => {
        expect(screen.getByText('Player One')).toBeInTheDocument();
    });
    await user.click(screen.getByText('Override Score'));
    await waitFor(() => {
        expect(screen.getByText('✏️ Manual Score Override')).toBeInTheDocument();
    });

    const cancelButton = screen.getByText('Cancel');
    await user.click(cancelButton);

    await waitFor(() => {
      expect(screen.queryByText('✏️ Manual Score Override')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Override Score')).toBeInTheDocument();
});

    it('handleScoreOverride: should show alert for invalid score', async () => {
    setupSuccessfulLoad();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );
    await waitFor(() => screen.getByText('Player One'));

    await user.click(screen.getByText('Override Score'));
    const scoreInput = screen.getByPlaceholderText('Enter score (0-100)');
    await user.clear(scoreInput);
    await user.type(scoreInput, '105'); 
    await user.type(screen.getByPlaceholderText("Explain why you're overriding the score..."), 'Reason');
    await user.click(screen.getByText('Apply Override'));

    await waitFor(() => {
        expect(global.alert).toHaveBeenCalledWith('Please enter a valid score between 0 and 100');
    });
    expect(mockFetch).not.toHaveBeenCalledWith(
        '/api/tutor/score/override',
        expect.anything() 
    );
});

    it('handleScoreOverride: should show alert for missing reason', async () => {
    setupSuccessfulLoad();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );
    await waitFor(() => screen.getByText('Player One'));

    await user.click(screen.getByText('Override Score'));
    const scoreInput = screen.getByPlaceholderText('Enter score (0-100)');
    await user.clear(scoreInput);
    await user.type(scoreInput, '75');
    await user.clear(screen.getByPlaceholderText("Explain why you're overriding the score...")); 
    await user.click(screen.getByText('Apply Override'));

    await waitFor(() => {
        expect(global.alert).toHaveBeenCalledWith('Please provide a reason for the score override');
    });
    expect(mockFetch).not.toHaveBeenCalledWith(
        '/api/tutor/score/override',
        expect.anything()
    );
});



it('handleScoreOverride: should successfully override score and update UI', async () => {
    mockFetch.mockImplementation((urlInput) => {
        const url = getUrlString(urlInput);
        if (url.includes('/api/tutor/game/review')) {
            return Promise.resolve({ ok: true, json: async () => ({ responses: [...mockResponses] }) } as Response);
        }
        if (url.includes('/api/tutor/game/state')) {
            return Promise.resolve({ ok: true, json: async () => ({ active: true, phase: 'RESULTS', questionMeta: { index: 0 } }) } as Response);
        }
        if (url.includes('/api/tutor/score/override')) {
            return Promise.resolve({ ok: true, json: async () => ({ success: true }) } as Response);
        }
        return Promise.reject(new Error(`Unhandled fetch: ${url}`));
    });

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );
    await waitFor(() => screen.getByText('Player One'));

    await user.click(screen.getByText('Override Score'));
    const scoreInput = screen.getByPlaceholderText('Enter score (0-100)');
    await user.clear(scoreInput);
    await user.type(scoreInput, '75');
    await user.type(screen.getByPlaceholderText("Explain why you're overriding the score..."), 'Test Reason');
    await user.click(screen.getByText('Apply Override')); 

    await waitFor(() => {
        expect(global.alert).toHaveBeenCalledWith('Score override applied successfully!');
    });
    expect(mockFetch).toHaveBeenCalledWith(
        '/api/tutor/score/override',
        expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
                studentName: 'Player One',
                newScore: 75,
                reason: 'Test Reason',
                questionIndex: 0
            })
        })
    );

    await waitFor(() => {
        expect(screen.getByText('75')).toBeInTheDocument(); 
    });

    expect(screen.queryByText('90')).not.toBeInTheDocument(); 
    expect(screen.getByText('Manual Override (was 90)')).toBeInTheDocument(); 
    expect(screen.queryByText('✏️ Manual Score Override')).not.toBeInTheDocument(); 
});

it('handleNextQuestion: should navigate to next question on success', async () => {
    setupSuccessfulLoad();
    mockFetch.mockImplementation((urlInput) => {
        const url = getUrlString(urlInput);
        if (url.includes('/api/tutor/round/next')) {
            return Promise.resolve({ ok: true, json: async () => ({ success: true }) } as Response);
        }
        if (url.includes('/api/tutor/round/start-next')) {
            return Promise.resolve({ ok: true, json: async () => ({ success: true }) } as Response);
        }
         if (url.includes('/api/tutor/game/review')) {
            return Promise.resolve({ ok: true, json: async () => ({ responses: mockResponses }) } as Response);
        }
        if (url.includes('/api/tutor/game/state')) {
             return Promise.resolve({ ok: true, json: async () => ({ active: true, phase: 'RESULTS', questionMeta: { index: 0 } }) } as Response);
        }
        return Promise.reject(new Error(`Unhandled fetch in success test: ${url}`));
    });

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );
    await waitFor(() => screen.getByText('Player One')); 

    const nextQuestionButton = screen.getByText('Next Question →');
    await user.click(nextQuestionButton);

    await waitFor(() => {
        expect(screen.getByText('Loading...')).toBeInTheDocument();
        expect(nextQuestionButton).toBeDisabled();
    });

    await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/tutor/question', { replace: true });
    });

});

    it('handleNextQuestion: should navigate to leaderboard when game is over', async () => {
    setupSuccessfulLoad();
    mockFetch.mockImplementation((urlInput) => {
        const url = getUrlString(urlInput);
        if (url.includes('/api/tutor/round/next')) {
            return Promise.resolve({ ok: true, json: async () => ({ success: true }) } as Response);
        }
        if (url.includes('/api/tutor/round/start-next')) {
            return Promise.resolve({
                ok: false,
                status: 400,
                json: async () => ({ detail: 'no more questions available' })
            } as Response);
        }
        if (url.includes('/api/tutor/game/leaderboard')) {
            return Promise.resolve({ ok: true, json: async () => ({ success: true }) } as Response);
        }
         if (url.includes('/api/tutor/game/review')) {
            return Promise.resolve({ ok: true, json: async () => ({ responses: mockResponses }) } as Response);
        }
        if (url.includes('/api/tutor/game/state')) {
             return Promise.resolve({ ok: true, json: async () => ({ active: true, phase: 'RESULTS', questionMeta: { index: 0 } }) } as Response);
        }
        return Promise.reject(new Error(`Unhandled fetch in game over test: ${url}`));
    });

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );
    await waitFor(() => screen.getByText('Player One'));

    const nextQuestionButton = screen.getByText('Next Question →');
    await user.click(nextQuestionButton);

    await waitFor(() => {
        expect(screen.getByText('Loading...')).toBeInTheDocument();
    });

    await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/tutor/leaderboard', { replace: true });
    });
});

    it('handleNextQuestion: should show alert if /round/next fails', async () => {
    setupSuccessfulLoad();
    mockFetch.mockImplementation((urlInput) => {
        const url = getUrlString(urlInput);
        if (url.includes('/api/tutor/round/next')) {
            return Promise.resolve({
                ok: false,
                status: 500,
                json: async () => ({ detail: 'Round next failed' })
            } as Response);
        }
         if (url.includes('/api/tutor/game/review')) {
            return Promise.resolve({ ok: true, json: async () => ({ responses: mockResponses }) } as Response);
        }
        if (url.includes('/api/tutor/game/state')) {
             return Promise.resolve({ ok: true, json: async () => ({ active: true, phase: 'RESULTS', questionMeta: { index: 0 } }) } as Response);
        }
        return Promise.reject(new Error(`Unhandled fetch in round/next fail test: ${url}`));
    });

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );
    await waitFor(() => screen.getByText('Player One'));

    const nextQuestionButton = screen.getByText('Next Question →');
    await user.click(nextQuestionButton);

    await waitFor(() => {
        expect(global.alert).toHaveBeenCalledWith('Round next failed'); 
    });

    await waitFor(() => {
         expect(screen.getByText('Next Question →')).toBeEnabled();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/tutor/question', expect.anything());
    expect(mockNavigate).not.toHaveBeenCalledWith('/tutor/leaderboard', expect.anything());
});

    it('handleNextQuestion: should show alert if /round/start-next fails (other error)', async () => {
    setupSuccessfulLoad();
    mockFetch.mockImplementation((urlInput) => {
        const url = getUrlString(urlInput);
        if (url.includes('/api/tutor/round/next')) {
            return Promise.resolve({ ok: true, json: async () => ({ success: true }) } as Response);
        }
        if (url.includes('/api/tutor/round/start-next')) {
            return Promise.resolve({
                ok: false,
                status: 500,
                json: async () => ({ detail: 'Start next failed unexpectedly' })
            } as Response);
        }
         if (url.includes('/api/tutor/game/review')) {
            return Promise.resolve({ ok: true, json: async () => ({ responses: mockResponses }) } as Response);
        }
        if (url.includes('/api/tutor/game/state')) {
             return Promise.resolve({ ok: true, json: async () => ({ active: true, phase: 'RESULTS', questionMeta: { index: 0 } }) } as Response);
        }
        return Promise.reject(new Error(`Unhandled fetch in start-next fail test: ${url}`));
    });

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );
    await waitFor(() => screen.getByText('Player One'));

    const nextQuestionButton = screen.getByText('Next Question →');
    await user.click(nextQuestionButton);

    await waitFor(() => {
        expect(global.alert).toHaveBeenCalledWith('Start next failed unexpectedly'); 
    })
    await waitFor(() => {
         expect(screen.getByText('Next Question →')).toBeEnabled();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('/tutor/question', expect.anything());
    expect(mockNavigate).not.toHaveBeenCalledWith('/tutor/leaderboard', expect.anything());
});

    it('handleEndGame: should call end game API and navigate on success', async () => {
    const token = 'test-end-token';
    localStorage.setItem('tutor_token', token); 

    mockFetch.mockImplementation(async (urlInput, init) => {
        const url = getUrlString(urlInput);

        if (url.includes('/api/tutor/game/review')) {
            return { ok: true, json: async () => ({ responses: mockResponses }), /*  other Response Stuff */ } as Response;
        }
        if (url.includes('/api/tutor/game/state')) {
            return { ok: true, json: async () => ({ active: true, phase: 'RESULTS', questionMeta: { index: 0 } }), /* other Response Stuff */ } as Response;
        }
        if (url.includes('/api/tutor/game/end') && init?.method === 'POST') {
            const headers = init?.headers as Record<string, string>;
            expect(headers?.['Authorization']).toBe(`Bearer ${token}`);


             return { ok: true, status: 200, /*  other Response stuff */ } as Response;
        }

        throw new Error(`Unhandled fetch in handleEndGame test: ${url}`);
    });


    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <MemoryRouter>
            <TutorReviewPage />
        </MemoryRouter>
    );


    await waitFor(() => screen.getByText('Player One'));


    const endGameButton = screen.getByRole('button', { name: /end game/i });
    await user.click(endGameButton);


    await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
            expect.stringContaining('/api/tutor/game/end'),
            expect.objectContaining({
                method: 'POST',
                headers: expect.objectContaining({
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                })
            })
        );
    });


    await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/tutor', { replace: true });
    });


});   

    
    it('should display plain text response body', async () => {
    setupSuccessfulLoad([{ name: 'Test User', body: 'Just plain text.' }]);
    render(<MemoryRouter><TutorReviewPage /></MemoryRouter>);


    await waitFor(() => {
        expect(screen.getByText('Just plain text.')).toBeInTheDocument();
    });
});

it('should display formatted MCQ option for numeric response body', async () => {

    setupSuccessfulLoad([{ name: 'Test User', body: '1' }]);
    render(<MemoryRouter><TutorReviewPage /></MemoryRouter>);


    await waitFor(() => {
        expect(screen.getByText('Selected option 2')).toBeInTheDocument();
    });
});

it('should display the "answer" field from a JSON response body', async () => {

    const jsonBody = JSON.stringify({ answer: 'JSON Answer Text', other: 123 });
    setupSuccessfulLoad([{ name: 'Test User', body: jsonBody }]);
    render(<MemoryRouter><TutorReviewPage /></MemoryRouter>);


    await waitFor(() => {
        expect(screen.getByText('JSON Answer Text')).toBeInTheDocument();
    });
});
    


const getUrlString = (urlInput: string | URL | Request) => {
  if (typeof urlInput === 'string') {
    return urlInput;
  }
  if (urlInput instanceof URL) {
    return urlInput.toString();
  }
  return (urlInput as Request).url.toString();
};


const renderComponent = () => {
  return render(
    <MemoryRouter>
      <TutorReviewPage />
    </MemoryRouter>
  );
};


const mockGameStateSuccess = () =>
  Promise.resolve({
    ok: true,
    json: async () => ({
      active: true,
      phase: 'RESULTS',
      questionMeta: { index: 0 },
    }),
  }) as Promise<Response>;


describe('TutorReviewPage: Data Loading Errors', () => {
  

  it('should display an error message if the server returns a non-OK response', async () => {
    mockFetch.mockImplementation((urlInput) => {
      const url = getUrlString(urlInput);
      
      if (url.includes('/api/tutor/game/review')) {
        return Promise.resolve({
          ok: false, 
          status: 500,
          json: async () => ({ message: 'Server meltdown' }),
        }) as Promise<Response>;
      }
      if (url.includes('/api/tutor/game/state')) {
        return mockGameStateSuccess(); 
      }
      return Promise.reject(new Error(`Unhandled fetch for URL: ${url}`));
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Failed to fetch responses')).toBeInTheDocument();
    });


    expect(screen.queryByText(/loading.../i)).not.toBeInTheDocument();
    expect(screen.queryByText('Player One')).not.toBeInTheDocument();
  });


  it('should display an error message if the fetch call fails (network error)', async () => {

    mockFetch.mockImplementation((urlInput) => {
      const url = getUrlString(urlInput);
      
      if (url.includes('/api/tutor/game/review')) {
        return Promise.reject(new Error('Network failure')); 
      }
      if (url.includes('/api/tutor/game/state')) {
        return mockGameStateSuccess(); 
      }
      return Promise.reject(new Error(`Unhandled fetch for URL: ${url}`));
    });

    renderComponent();
    
    await waitFor(() => {
      expect(screen.getByText('Network failure')).toBeInTheDocument();
    });

    expect(screen.queryByText(/loading.../i)).not.toBeInTheDocument();
    expect(screen.queryByText('Player One')).not.toBeInTheDocument();
  });

});


describe('TutorReviewPage: Student Answer Formatting', () => {

  it('should display "(No response provided)" if the response body is empty', async () => {

    const mockData = [
      { name: 'Player One', body: '' } 
    ];
    
    setupSuccessfulLoad(mockData);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('(No response provided)')).toBeInTheDocument();
    });
  });


  it('should display the original text if body looks like JSON but is malformed', async () => {
    const malformedJson = '{name: "Player", "score": 100}';

    const mockData = [
      { name: 'Player Malformed', body: malformedJson }
    ];

    setupSuccessfulLoad(mockData);
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(malformedJson)).toBeInTheDocument();
    });
  });

}); 

describe('TutorReviewPage: State Loading', () => {


  it('should log a warning if fetching the question index fails', async () => {

    const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const mockNetworkError = new Error('Network failure for game state');
    
    mockFetch.mockImplementation((urlInput) => {
      const url = getUrlString(urlInput);

      if (url.includes('/api/tutor/game/state')) {
        return Promise.reject(mockNetworkError);
      }
      
      if (url.includes('/api/tutor/game/review')) {

        return Promise.resolve({
          ok: true,
          json: async () => ({ responses: [] }),
        }) as Promise<Response>;
      }
      
      return Promise.reject(new Error(`Unhandled fetch for URL: ${url}`));
    });

    renderComponent();

    await waitFor(() => {
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        '[TutorReview] Failed to fetch question index:',
        mockNetworkError
      );
    });

    consoleWarnSpy.mockRestore();
  });

});
    
    

})
